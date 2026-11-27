use rusqlite::{params_from_iter, types::{Value, ValueRef}, Connection};
use serde_json::{json, Value as J};
use std::sync::Mutex;
use tauri::Manager;

struct Db(Mutex<Connection>);

fn to_val(v: &J) -> Value {
    match v {
        J::Null => Value::Null,
        J::Bool(b) => Value::Integer(*b as i64),
        J::Number(n) => n.as_i64().map(Value::Integer).unwrap_or(Value::Real(n.as_f64().unwrap_or(0.0))),
        J::String(s) => Value::Text(s.clone()),
        o => Value::Text(o.to_string()),
    }
}

#[tauri::command]
fn db_query(db: tauri::State<Db>, sql: String, params: Vec<J>) -> Result<Vec<J>, String> {
    let c = db.0.lock().unwrap();
    let mut st = c.prepare(&sql).map_err(|e| e.to_string())?;
    let names: Vec<String> = st.column_names().iter().map(|s| s.to_string()).collect();
    let rows = st
        .query_map(params_from_iter(params.iter().map(to_val)), |r| {
            let mut m = serde_json::Map::new();
            for (i, n) in names.iter().enumerate() {
                let v = match r.get_ref(i)? {
                    ValueRef::Integer(x) => json!(x),
                    ValueRef::Real(x) => json!(x),
                    ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                    _ => J::Null,
                };
                m.insert(n.clone(), v);
            }
            Ok(J::Object(m))
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
fn db_exec(db: tauri::State<Db>, sql: String, params: Vec<J>) -> Result<i64, String> {
    let c = db.0.lock().unwrap();
    c.execute(&sql, params_from_iter(params.iter().map(to_val))).map_err(|e| e.to_string())?;
    Ok(c.last_insert_rowid())
}

// Runs many statements as ONE transaction (all succeed or none are saved).
#[tauri::command]
fn db_batch(db: tauri::State<Db>, stmts: Vec<(String, Vec<J>)>) -> Result<(), String> {
    let mut c = db.0.lock().unwrap();
    let tx = c.transaction().map_err(|e| e.to_string())?;
    for (sql, p) in stmts {
        tx.execute(&sql, params_from_iter(p.iter().map(to_val))).map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
fn db_backup(app: tauri::AppHandle, db: tauri::State<Db>) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("backups");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let path = dir.join(format!("pos-backup-{}.db", secs));
    let c = db.0.lock().unwrap();
    c.execute("VACUUM INTO ?1", [path.to_string_lossy().to_string()]).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

// Saves CSV exports to Documents\UniversalPOS-Exports
#[tauri::command]
fn save_export(app: tauri::AppHandle, name: String, content: String) -> Result<String, String> {
    let dir = app.path().document_dir().map_err(|e| e.to_string())?.join("UniversalPOS-Exports");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let safe: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || "-_.".contains(*c)).collect();
    let p = dir.join(safe);
    std::fs::write(&p, content).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().to_string())
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT, price REAL DEFAULT 0, cost REAL DEFAULT 0, stock REAL DEFAULT 0, track INTEGER DEFAULT 1, barcode TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, ref TEXT);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, created TEXT, customer_id INTEGER, customer TEXT, ref TEXT, subtotal REAL, discount REAL, tax REAL, total REAL, method TEXT);
CREATE TABLE IF NOT EXISTS sale_items(id INTEGER PRIMARY KEY, sale_id TEXT, item_id INTEGER, name TEXT, qty REAL, price REAL);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created);
CREATE INDEX IF NOT EXISTS idx_si_sale ON sale_items(sale_id);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, role TEXT NOT NULL, pin TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, sale_id TEXT, method TEXT, amount REAL);
CREATE TABLE IF NOT EXISTS refunds(id INTEGER PRIMARY KEY, sale_id TEXT, created TEXT, user TEXT, amount REAL, reason TEXT);
CREATE TABLE IF NOT EXISTS holds(id INTEGER PRIMARY KEY, label TEXT, appt TEXT, customer_id INTEGER, ref TEXT, data TEXT, created TEXT);
CREATE INDEX IF NOT EXISTS idx_pay_sale ON payments(sale_id);
CREATE INDEX IF NOT EXISTS idx_ref_sale ON refunds(sale_id);
";

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?; // %APPDATA%\com.universalpos.app
            std::fs::create_dir_all(&dir)?;
            let c = Connection::open(dir.join("pos.db"))?;
            c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")?;
            c.execute_batch(SCHEMA)?;
            // v1.1 migrations (safe to re-run; errors = column already exists)
            let _ = c.execute("ALTER TABLE sales ADD COLUMN user TEXT", ());
            let _ = c.execute("ALTER TABLE sale_items ADD COLUMN refunded REAL DEFAULT 0", ());
            c.execute_batch("INSERT INTO payments(sale_id,method,amount) SELECT id,method,total FROM sales WHERE id NOT IN (SELECT sale_id FROM payments);")?;
            // daily automatic backup, keep the newest 14
            let bdir = dir.join("backups");
            let _ = std::fs::create_dir_all(&bdir);
            let day = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() / 86400).unwrap_or(0);
            let today = bdir.join(format!("auto-{:08}.db", day));
            if !today.exists() { let _ = c.execute("VACUUM INTO ?1", [today.to_string_lossy().to_string()]); }
            if let Ok(rd) = std::fs::read_dir(&bdir) {
                let mut v: Vec<_> = rd.filter_map(|e| e.ok()).map(|e| e.path())
                    .filter(|p| p.file_name().map_or(false, |n| n.to_string_lossy().starts_with("auto-"))).collect();
                v.sort();
                while v.len() > 14 { let _ = std::fs::remove_file(v.remove(0)); }
            }
            app.manage(Db(Mutex::new(c)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db_query, db_exec, db_batch, db_backup, save_export])
        .run(tauri::generate_context!())
        .expect("error while running app");
}
