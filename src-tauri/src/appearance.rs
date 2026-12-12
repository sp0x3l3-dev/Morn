use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{fs, time::Duration};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Look {
    Rose,
    Hot,
    Blush,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Appearance {
    logo: Look,
    accent: Look,
}

pub(crate) fn open(app: &AppHandle) -> Result<Connection, String> {
    let folder = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "Morn could not find the local data folder.")?;
    fs::create_dir_all(&folder)
        .map_err(|_| "Morn could not create its settings folder. Check folder permissions.")?;
    let conn = Connection::open(folder.join("morn.sqlite3"))
        .map_err(|_| "Morn could not open its settings database.")?;
    initialize(&conn).map_err(|_| "Morn could not prepare its settings database.")?;
    Ok(conn)
}

fn initialize(conn: &Connection) -> rusqlite::Result<()> {
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        ) STRICT;",
    )
}

fn read(conn: &Connection) -> Result<Option<Appearance>, String> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'appearance'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| "Morn could not read the saved appearance.")?;
    value
        .map(|json| {
            serde_json::from_str(&json)
                .map_err(|_| "The saved appearance is invalid. Choose a new look.".to_owned())
        })
        .transpose()
}

fn write(conn: &Connection, appearance: Appearance) -> Result<(), String> {
    let json = serde_json::to_string(&appearance)
        .map_err(|_| "Morn could not encode the selected appearance.")?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('appearance', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![json],
    )
    .map_err(|_| "Morn could not save the appearance. Check available disk space.")?;
    Ok(())
}

#[tauri::command]
pub async fn read_appearance(app: AppHandle) -> Result<Option<Appearance>, String> {
    tauri::async_runtime::spawn_blocking(move || read(&open(&app)?))
        .await
        .map_err(|_| "The appearance reader stopped unexpectedly.")?
}

#[tauri::command]
pub async fn save_appearance(app: AppHandle, appearance: Appearance) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write(&open(&app)?, appearance))
        .await
        .map_err(|_| "The appearance writer stopped unexpectedly.")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_looks_round_trip_without_growing_the_table() {
        let db = Connection::open_in_memory().unwrap();
        initialize(&db).unwrap();
        assert_eq!(read(&db).unwrap(), None);
        for logo in [Look::Rose, Look::Hot, Look::Blush] {
            for accent in [Look::Rose, Look::Hot, Look::Blush] {
                let next = Appearance { logo, accent };
                write(&db, next).unwrap();
                assert_eq!(read(&db).unwrap(), Some(next));
            }
        }
        let rows: i64 = db
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 1);
    }

    #[test]
    fn appearance_survives_closing_and_reopening_sqlite() {
        let path = std::env::temp_dir().join(format!(
            "morn-look-{}-{}.sqlite3",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let saved = Appearance {
            logo: Look::Blush,
            accent: Look::Rose,
        };
        {
            let db = Connection::open(&path).unwrap();
            initialize(&db).unwrap();
            write(&db, saved).unwrap();
        }
        {
            let db = Connection::open(&path).unwrap();
            initialize(&db).unwrap();
            assert_eq!(read(&db).unwrap(), Some(saved));
        }
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn accepts_the_frontend_shape_and_rejects_unknown_values() {
        let good = r#"{"logo":"hot","accent":"blush"}"#;
        let bad = r#"{"logo":"hot","accent":"purple"}"#;
        let look = serde_json::from_str::<Appearance>(good).unwrap();
        assert_eq!(serde_json::to_string(&look).unwrap(), good);
        assert!(serde_json::from_str::<Appearance>(bad).is_err());
    }
}
