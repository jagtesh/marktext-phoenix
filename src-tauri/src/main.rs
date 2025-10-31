#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use encoding_rs::{UTF_16BE, UTF_16LE};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::Path;
use tauri::api::dialog::blocking::FileDialogBuilder;
use tauri::{AppHandle, Manager, Window};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct BootstrapState {
    debug: bool,
    window_id: u32,
    r#type: String,
    user_data_path: String,
    initial_state: Option<InitialRendererState>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EncodingInfo {
    encoding: String,
    is_bom: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InitialRendererState {
    code_font_family: Option<String>,
    code_font_size: Option<u32>,
    hide_scrollbar: Option<bool>,
    theme: Option<String>,
    title_bar_style: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MarkdownDocumentRaw {
    markdown: String,
    filename: String,
    pathname: String,
    encoding: EncodingInfo,
    line_ending: String,
    adjust_line_ending_on_save: bool,
    trim_trailing_newline: u8,
    is_mixed_line_endings: bool,
}

#[tauri::command]
fn bootstrap_state(app: AppHandle, window: Window) -> Result<BootstrapState, String> {
    let resolver = app.path_resolver();
    let user_data_path = resolver
        .app_data_dir()
        .ok_or_else(|| "Failed to resolve app data directory".to_string())?;

    let debug = cfg!(debug_assertions);

    // NOTE: Multi-window support will assign distinct IDs later.
    let window_id = match window.label() {
        "main" => 1,
        _ => 0,
    };

    Ok(BootstrapState {
        debug,
        window_id,
        r#type: "editor".to_string(),
        user_data_path: user_data_path
            .to_str()
            .ok_or_else(|| "User data path contains invalid UTF-8".to_string())?
            .to_string(),
        initial_state: None,
    })
}

#[tauri::command]
async fn open_markdown_dialog() -> Result<Option<MarkdownDocumentRaw>, String> {
    let selected = FileDialogBuilder::new()
        .add_filter(
            "Markdown",
            &["md", "markdown", "mdown", "mkd", "mdtxt", "txt"],
        )
        .pick_file();

    let Some(path) = selected else {
        return Ok(None);
    };

    let doc = tauri::async_runtime::spawn_blocking(move || load_markdown_file(&path))
        .await
        .map_err(|err| err.to_string())??;

    Ok(Some(doc))
}

#[tauri::command]
async fn ipc_invoke(channel: String, args: Vec<Value>) -> Result<Value, String> {
    tracing::warn!(target: "ipc", channel = %channel, ?args, "ipc_invoke not implemented");
    Err(format!(
        "Channel {channel} is not implemented for Tauri runtime"
    ))
}

#[tauri::command]
async fn ipc_send(channel: String, args: Vec<Value>) -> Result<(), String> {
    tracing::warn!(target: "ipc", channel = %channel, ?args, "ipc_send not implemented" );
    Ok(())
}

fn main() {
    if tracing_subscriber::fmt::try_init().is_err() {
        // Subscriber already set – ignore.
    }

    tauri::Builder::default()
        .setup(|app| {
            if let Some(window) = app.get_window("main") {
                window.show()?;
                window.set_focus()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap_state,
            open_markdown_dialog,
            ipc_invoke,
            ipc_send
        ])
        .run(tauri::generate_context!())
        .expect("error while running MarkText (Tauri)");
}

fn load_markdown_file(path: &Path) -> Result<MarkdownDocumentRaw, String> {
    let bytes = fs::read(path).map_err(|err| err.to_string())?;
    let (raw_text, encoding_info) = decode_buffer(bytes)?;

    let preferred_eol = "lf";

    let line_ending_info = analyze_line_endings(&raw_text);
    let line_ending = if line_ending_info.only_crlf {
        String::from("crlf")
    } else if line_ending_info.only_lf {
        String::from("lf")
    } else {
        preferred_eol.to_string()
    };

    let is_mixed_line_endings = line_ending_info.is_mixed;

    let normalized = normalize_line_endings(&raw_text);

    let trim_trailing_newline = compute_trim_trailing_newline(&normalized);
    let adjust_line_ending_on_save = line_ending == "crlf";

    let filename = path
        .file_name()
        .map(|os| os.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled.md".to_string());

    Ok(MarkdownDocumentRaw {
        markdown: normalized,
        filename,
        pathname: path.to_string_lossy().to_string(),
        encoding: encoding_info,
        line_ending,
        adjust_line_ending_on_save,
        trim_trailing_newline,
        is_mixed_line_endings,
    })
}

struct LineEndingInfo {
    only_lf: bool,
    only_crlf: bool,
    is_mixed: bool,
}

fn analyze_line_endings(input: &str) -> LineEndingInfo {
    let mut has_crlf = false;
    let mut has_lf = false;
    let mut has_cr = false;

    let bytes = input.as_bytes();
    let mut idx = 0;
    while idx < bytes.len() {
        match bytes[idx] {
            b'\r' => {
                if idx + 1 < bytes.len() && bytes[idx + 1] == b'\n' {
                    has_crlf = true;
                    idx += 1;
                } else {
                    has_cr = true;
                }
            }
            b'\n' => {
                has_lf = true;
            }
            _ => {}
        }
        idx += 1;
    }

    let only_crlf = has_crlf && !has_lf && !has_cr;
    let only_lf = has_lf && !has_crlf && !has_cr;
    let is_mixed = (!only_crlf && has_crlf) || (!only_lf && has_lf) || has_cr;

    LineEndingInfo {
        only_lf,
        only_crlf,
        is_mixed,
    }
}

fn normalize_line_endings(input: &str) -> String {
    let mut normalized = input.replace("\r\n", "\n");
    normalized = normalized.replace('\r', "\n");
    normalized
}

fn compute_trim_trailing_newline(markdown: &str) -> u8 {
    if markdown.is_empty() {
        return 3;
    }

    if markdown.ends_with("\n\n") {
        2
    } else if markdown.ends_with('\n') {
        1
    } else {
        0
    }
}

fn decode_buffer(bytes: Vec<u8>) -> Result<(String, EncodingInfo), String> {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let text = String::from_utf8(bytes[3..].to_vec()).map_err(|err| err.to_string())?;
        return Ok((
            text,
            EncodingInfo {
                encoding: "utf8".to_string(),
                is_bom: true,
            },
        ));
    }

    if bytes.starts_with(&[0xFF, 0xFE]) {
        let slice = &bytes[2..];
        let (cow, _) = UTF_16LE.decode_without_bom_handling(slice);
        return Ok((
            cow.into_owned(),
            EncodingInfo {
                encoding: "utf16le".to_string(),
                is_bom: true,
            },
        ));
    }

    if bytes.starts_with(&[0xFE, 0xFF]) {
        let slice = &bytes[2..];
        let (cow, _) = UTF_16BE.decode_without_bom_handling(slice);
        return Ok((
            cow.into_owned(),
            EncodingInfo {
                encoding: "utf16be".to_string(),
                is_bom: true,
            },
        ));
    }

    match String::from_utf8(bytes.clone()) {
        Ok(text) => Ok((
            text,
            EncodingInfo {
                encoding: "utf8".to_string(),
                is_bom: false,
            },
        )),
        Err(_err) => {
            let text = String::from_utf8_lossy(&bytes).into_owned();
            Ok((
                text,
                EncodingInfo {
                    encoding: "utf8".to_string(),
                    is_bom: false,
                },
            ))
        }
    }
}
