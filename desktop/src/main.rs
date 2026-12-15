#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use tauri::{Manager, State};
#[derive(Default)]
struct Search(Mutex<Option<Arc<AtomicBool>>>);
impl Search {
    fn stop(&self) {
        if let Some(token) = self.0.lock().unwrap().as_ref() {
            token.store(true, Ordering::Release)
        }
    }
}
#[tauri::command]
fn cancel(state: State<Search>) {
    state.stop()
}
#[tauri::command]
async fn compute(job: gbp_team::Job, state: State<'_, Search>) -> Result<Value, String> {
    let token = Arc::new(AtomicBool::new(false));
    {
        let mut active = state.0.lock().unwrap();
        if active.is_some() {
            return Err("已有计算任务".into());
        }
        *active = Some(token.clone());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        gbp_team::run_with_cancel(job, || token.load(Ordering::Acquire)).map_err(|e| e.to_string())
    })
    .await;
    *state.0.lock().unwrap() = None;
    result.map_err(|e| e.to_string())?
}

// Compiled charts live only for this process. Persistent originals are held by IndexedDB.
#[derive(Default)]
struct Compiled(Mutex<gbp_team::route::Charts>);
#[tauri::command]
async fn stage_charts(
    batch: gbp_team::route::Charts,
    cache: State<'_, Compiled>,
) -> Result<(), String> {
    let mut map = cache.0.lock().unwrap();
    for (key, song) in batch {
        if song.slot != 0 || song.notes.is_empty() {
            return Err("无效谱面".into());
        }
        map.insert(key, song);
    }
    Ok(())
}
#[tauri::command]
async fn plan_route(
    request: gbp_team::route::Request,
    state: State<'_, Search>,
    cache: State<'_, Compiled>,
) -> Result<Value, String> {
    let token = Arc::new(AtomicBool::new(false));
    {
        let mut active = state.0.lock().unwrap();
        if active.is_some() {
            return Err("已有计算任务".into());
        }
        *active = Some(token.clone());
    }
    let charts = cache.0.lock().unwrap().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        gbp_team::route::plan(request, &charts, &|| token.load(Ordering::Acquire))
    })
    .await;
    *state.0.lock().unwrap() = None;
    result.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn save_export(content: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = rfd::FileDialog::new()
            .set_title("导出档案")
            .add_filter("JSON", &["json"])
            .set_file_name("GBP-profile.json")
            .save_file()
        else {
            return Ok(false);
        };
        std::fs::write(path, content).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn public_path(url: &str) -> bool {
    let Some(path) = url.strip_prefix("https://hhwx.org/api/bandori/") else {
        return url == "https://bestdori.com/api/cards/all.5.json";
    };
    match path.split('/').collect::<Vec<_>>().as_slice() {
        ["master", "characters", "main"]
        | [
            "master",
            "skills" | "cards" | "events" | "areaItems" | "music",
        ] => true,
        [
            "charts",
            id,
            "easy" | "normal" | "hard" | "expert" | "special",
        ] => id.parse::<u32>().is_ok(),
        _ => false,
    }
}
#[tauri::command]
async fn download(
    http: State<'_, reqwest::Client>,
    url: String,
    headers: Value,
) -> Result<Value, String> {
    if !public_path(&url) {
        return Err("非公共资源".into());
    }
    let mut request = http.get(url);
    for key in ["If-Modified-Since", "If-None-Match"] {
        if let Some(v) = headers[key].as_str() {
            request = request.header(key, v)
        }
    }
    let res = request.send().await.map_err(|e| e.to_string())?;
    let mut meta = json!({});
    for key in ["etag", "last-modified", "cache-control"] {
        if let Some(v) = res.headers().get(key).and_then(|v| v.to_str().ok()) {
            meta[key] = json!(v)
        }
    }
    Ok(
        json!({"status":res.status().as_u16(),"headers":meta,"text":res.text().await.map_err(|e|e.to_string())?}),
    )
}
#[tauri::command]
async fn art(
    http: State<'_, reqwest::Client>,
    id: u32,
    resource: String,
    trained: bool,
    full: bool,
) -> Result<String, String> {
    if resource.len() > 64
        || !resource
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err("资源名无效".into());
    }
    let suffix = if trained { "after_training" } else { "normal" };
    let path = if full {
        format!("characters/resourceset/{resource}_rip/card_{suffix}.png")
    } else {
        format!("thumb/chara/card{:05}_rip/{resource}_{suffix}.png", id / 50)
    };
    for region in ["cn", "jp"] {
        if let Ok(response) = http
            .get(format!("https://bestdori.com/assets/{region}/{path}"))
            .timeout(Duration::from_secs(8))
            .send()
            .await
            && response.status().is_success()
        {
            let bytes = response.bytes().await.map_err(|e| e.to_string())?;
            if bytes.starts_with(b"\x89PNG")
                || bytes.starts_with(b"RIFF")
                || bytes.starts_with(b"\xff\xd8")
            {
                return Ok(format!("data:image/png;base64,{}", STANDARD.encode(bytes)));
            }
        }
    }
    Err("暂无卡图".into())
}
#[tauri::command]
fn location(app: tauri::AppHandle) -> Result<String, String> {
    Ok(root(&app)?.to_string_lossy().into_owned())
}
fn root(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .parent()
        .unwrap()
        .to_owned();
    storage_root(&dir, || app.path().app_local_data_dir().map_err(|e| e.to_string()))
}

fn storage_root(
    dir: &std::path::Path,
    standard: impl FnOnce() -> Result<std::path::PathBuf, String>,
) -> Result<std::path::PathBuf, String> {
    if dir.join("portable.flag").exists() {
        Ok(dir.join("UserData"))
    } else {
        standard()
    }
}
// Keep the normal minimum unless the available logical work area is smaller.
fn window_bounds(saved: f64, minimum: f64, available: f64) -> (f64, f64) {
    let min = minimum.min(available);
    (saved.clamp(min, available), min)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .manage(Search::default())
        .manage(Compiled::default())
        .manage(
            reqwest::Client::builder()
                .timeout(Duration::from_secs(18))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .unwrap(),
        )
        .setup(|app| {
            let dir = root(app.handle())?;
            let mut builder =
                tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
                    .data_directory(dir.join("WebView"));
            let (w, h, max) = std::fs::read(dir.join("window.json"))
                .ok()
                .and_then(|raw| serde_json::from_slice::<(f64, f64, bool)>(&raw).ok())
                .unwrap_or((1140., 780., false));
            let (mut available_w, mut available_h) = (f64::MAX, f64::MAX);
            if let Some(m) = app.primary_monitor()? {
                let space = m.work_area().size.to_logical::<f64>(m.scale_factor());
                available_w = (space.width - 16.).max(1.);
                available_h = (space.height - 42.).max(1.);
            }
            let (width, min_width) = window_bounds(w, 900., available_w);
            let (height, min_height) = window_bounds(h, 610., available_h);
            builder = builder
                .min_inner_size(min_width, min_height)
                .inner_size(width, height)
                .maximized(max);
            let window = builder.build()?;
            #[cfg(windows)]
            {
                use windows::Win32::{
                    Foundation::{LPARAM, WPARAM},
                    System::LibraryLoader::GetModuleHandleW,
                    UI::WindowsAndMessaging::{
                        ICON_BIG, IDI_APPLICATION, LoadIconW, SendMessageW, WM_SETICON,
                    },
                };
                let hwnd = window.hwnd()?;
                // SAFETY: setup owns this live HWND. Tauri embeds the application icon
                // at IDI_APPLICATION. LoadIconW returns a shared process-lifetime handle.
                unsafe {
                    let module = GetModuleHandleW(None)?;
                    let icon = LoadIconW(Some(module.into()), IDI_APPLICATION)?;
                    SendMessageW(
                        hwnd,
                        WM_SETICON,
                        Some(WPARAM(ICON_BIG as usize)),
                        Some(LPARAM(icon.0 as isize)),
                    );
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                window.state::<Search>().stop();
                if let (Ok(dir), Ok(size), Ok(scale)) = (
                    root(window.app_handle()),
                    window.inner_size(),
                    window.scale_factor(),
                ) {
                    let s = size.to_logical::<f64>(scale);
                    let max = window.is_maximized().unwrap_or(false);
                    if s.width > 0. && s.height > 0. {
                        let _ = std::fs::write(
                            dir.join("window.json"),
                            json!([
                                if max { 1140. } else { s.width },
                                if max { 780. } else { s.height },
                                max
                            ])
                            .to_string(),
                        );
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            compute,
            stage_charts,
            plan_route,
            cancel,
            save_export,
            download,
            art,
            location
        ])
        .build(tauri::generate_context!())
        .expect("GBP-Team")
        .run(|app, event| {
            // Let WebView2 destroy its child windows before stopping the message pump.
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
            {
                api.prevent_exit();
                let handle = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(450));
                    handle.exit(0);
                });
            }
        });
}
#[cfg(test)]
mod tests {
    #[test]
    fn portable_data_never_uses_standard_storage() {
        let dir = std::env::temp_dir().join(format!("gbp-storage-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let standard = dir.join("appdata");
        assert_eq!(super::storage_root(&dir, || Ok(standard.clone())).unwrap(), standard);
        let flag = dir.join("portable.flag");
        std::fs::write(&flag, []).unwrap();
        assert_eq!(super::storage_root(&dir, || unreachable!()).unwrap(), dir.join("UserData"));
        std::fs::remove_file(flag).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn window_fits_scaled_work_area() {
        assert_eq!(super::window_bounds(780., 610., 438.), (438., 438.));
        assert_eq!(super::window_bounds(300., 610., 900.), (610., 610.));
        assert_eq!(super::window_bounds(1140., 900., 1280.), (1140., 900.));
    }

    #[test]
    fn allowlist() {
        assert!(super::public_path(
            "https://hhwx.org/api/bandori/charts/1/expert"
        ));
        for url in [
            "https://hhwx.org/api/bandori/account",
            "https://bestdori.com/api/cards/all.5.json?profile=1",
            "file:///private",
        ] {
            assert!(!super::public_path(url))
        }
    }
}
