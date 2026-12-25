//! The desktop app: the pages of `bloodmark tools` in a window of their own. Everything that a page can ask for is here.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{collections::HashSet, fs, io::Write, path::{Path, PathBuf}, sync::Mutex};
use tauri::{ipc::{InvokeBody, Request}, AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The files that this app wrote. A page can open these, and no others.
#[derive(Default)]
struct Kept(Mutex<HashSet<PathBuf>>);

/// Writes a file that a page made, and never over another one: the second `letter.pdf` is `letter (2).pdf`.
#[tauri::command]
fn keep_file(app: AppHandle, kept: State<'_, Kept>, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(all) = request.body() else { return Err("The file has no content.".into()) };
    let header = |name: &str| request.headers().get(name).and_then(|value| value.to_str().ok());
    let length: usize = header("name-length").and_then(|n| n.parse().ok()).filter(|n| *n <= all.len()).ok_or("The file has no name.")?;
    let (name, content) = all.split_at(length);
    let folder = if header("folder") == Some("temp") { app.path().temp_dir() } else { app.path().download_dir() }.map_err(|e| e.to_string())?;
    let path = write_new(&folder, &String::from_utf8_lossy(name), content).map_err(|e| e.to_string())?;
    kept.0.lock().unwrap().insert(path.clone());
    Ok(path.to_string_lossy().into_owned())
}

fn write_new(folder: &Path, name: &str, content: &[u8]) -> std::io::Result<PathBuf> {
    // Only a name, never a way into another folder.
    let name: String = name.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { ' ' } else { c }).collect();
    let name = Path::new(match name.trim_matches(|c| c == ' ' || c == '.') { "" => "document", name => name });
    let (stem, end) = (name.file_stem().unwrap_or_default().to_string_lossy(), name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    fs::create_dir_all(folder)?;
    for n in 1.. {
        let path = folder.join(if n == 1 { format!("{stem}{end}") } else { format!("{stem} ({n}){end}") });
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => return file.write_all(content).map(|_| path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 10_000 => (),
            Err(e) => return Err(e),
        }
    }
    unreachable!()
}

#[tauri::command]
fn open_file(app: AppHandle, kept: State<'_, Kept>, path: String) -> Result<(), String> {
    if !kept.0.lock().unwrap().contains(Path::new(&path)) { return Err("This file is not from Bloodmark.".into()) }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_link(app: AppHandle, link: String) -> Result<(), String> {
    let url = Url::parse(&link).map_err(|e| e.to_string())?;
    if !["https", "http", "mailto", "tel"].contains(&url.scheme()) { return Err("This link cannot be opened.".into()) }
    app.opener().open_url(link, None::<&str>).map_err(|e| e.to_string())
}

/// Is this one of the pages in the app?
fn is_own(url: &Url) -> bool { matches!(url.scheme(), "tauri" | "blob" | "about") || url.host_str() == Some("tauri.localhost") }

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(Kept::default())
        .invoke_handler(tauri::generate_handler![keep_file, open_file, open_link])
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("tools.html".into()))
                .title("Bloodmark")
                .inner_size(1280.0, 840.0)
                .min_inner_size(420.0, 520.0)
                // Without this, Windows gives dropped files to the app and not to the page.
                .disable_drag_drop_handler()
                .initialization_script(include_str!("page.js"))
                .on_navigation(move |url| {
                    if is_own(url) { return true }
                    let _ = open_link(handle.clone(), url.to_string());
                    false
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Bloodmark could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_never_replaces_another_and_stays_in_its_folder() {
        let folder = std::env::temp_dir().join(format!("bloodmark-test-{}", std::process::id()));
        let name = |given: &str| write_new(&folder, given, b"x").unwrap().strip_prefix(&folder).unwrap().to_string_lossy().into_owned();
        assert_eq!([name("Zoë.pdf"), name("Zoë.pdf"), name("../../a.pdf"), name("..")], ["Zoë.pdf", "Zoë (2).pdf", "a.pdf", "document"].map(String::from));
        fs::remove_dir_all(folder).unwrap();
    }
}
