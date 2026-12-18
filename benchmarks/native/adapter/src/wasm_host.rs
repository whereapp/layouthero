//! Single-threaded WASM host. One session lives in the module; `lh_dispose`
//! drops it. Pointers are byte offsets into the exported `memory`.

use crate::projection::{ProjectionProfile, ProjectionSession};
use serde::Deserialize;
use serde_json::Value;
use std::alloc::{Layout, alloc, dealloc};
use std::sync::Mutex;

fn session() -> &'static Mutex<Option<ProjectionSession>> {
    static SESSION: Mutex<Option<ProjectionSession>> = Mutex::new(None);
    &SESSION
}

#[derive(Deserialize)]
struct OpenRequest {
    document: Value,
    width: f32,
    height: f32,
    #[serde(default)]
    profile: Option<String>,
}

/// Allocate `len` bytes. The host frees them with `lh_dealloc`.
///
/// # Safety
/// `len` must fit the host's address space. A zero length returns null.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_alloc(len: u32) -> *mut u8 {
    let Some(layout) = byte_layout(len) else {
        return std::ptr::null_mut();
    };
    unsafe { alloc(layout) }
}

/// Free a buffer from `lh_alloc` or from an out-pointer written by `lh_open` / `lh_hit`.
///
/// # Safety
/// `ptr` and `len` must come from this module and must not be freed twice.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_dealloc(ptr: *mut u8, len: u32) {
    if ptr.is_null() {
        return;
    }
    let Some(layout) = byte_layout(len) else {
        return;
    };
    unsafe { dealloc(ptr, layout) }
}

fn byte_layout(len: u32) -> Option<Layout> {
    if len == 0 {
        return None;
    }
    Layout::from_size_align(len as usize, 1).ok()
}

/// Replace the session with a projection of the JSON request
/// `{ "document", "width", "height" }`.
///
/// On return, `*out_ptr` / `*out_len` describe a JSON buffer. Status `0` is
/// `{"ok":true,...}`. Status `1` is `{"ok":false,"error":...}` and no session
/// is kept.
///
/// # Safety
/// `in_ptr` must address `in_len` readable bytes. `out_ptr` and `out_len` must
/// be writable and 4-byte aligned.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_open(
    in_ptr: *const u8,
    in_len: u32,
    out_ptr: *mut u32,
    out_len: *mut u32,
) -> i32 {
    let parsed = unsafe { read_open(in_ptr, in_len) };
    let mut guard = session().lock().unwrap_or_else(|err| err.into_inner());
    if let Some(mut previous) = guard.take() {
        previous.dispose();
    }
    match parsed.and_then(|(json, width, height, profile)| {
        ProjectionSession::open_profile(&json, width, height, profile)
    }) {
        Ok(opened) => {
            let json = match opened.scene_json() {
                Ok(json) => json,
                Err(err) => {
                    unsafe { write_out(out_ptr, out_len, &error_json(&err.to_string())) };
                    return 1;
                }
            };
            *guard = Some(opened);
            unsafe { write_out(out_ptr, out_len, &json) };
            0
        }
        Err(err) => {
            unsafe { write_out(out_ptr, out_len, &error_json(&err.to_string())) };
            1
        }
    }
}

/// Hit-test the live session. `x_bits` and `y_bits` are `f32` bit patterns.
///
/// # Safety
/// `out_ptr` and `out_len` must be writable and 4-byte aligned.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_hit(
    x_bits: u32,
    y_bits: u32,
    out_ptr: *mut u32,
    out_len: *mut u32,
) -> i32 {
    let guard = session().lock().unwrap_or_else(|err| err.into_inner());
    let Some(opened) = guard.as_ref() else {
        unsafe { write_out(out_ptr, out_len, &error_json("session disposed")) };
        return 1;
    };
    match opened.hit_test(f32::from_bits(x_bits), f32::from_bits(y_bits)) {
        Ok(id) => {
            let json = serde_json::json!({
                "ok": true,
                "id": id.as_ref().map(lh_core::Id::as_str),
            });
            unsafe { write_out(out_ptr, out_len, &json.to_string()) };
            0
        }
        Err(err) => {
            unsafe { write_out(out_ptr, out_len, &error_json(&err.to_string())) };
            1
        }
    }
}

/// Drop the live session and its raster buffers.
#[unsafe(no_mangle)]
pub extern "C" fn lh_dispose() {
    let mut guard = session().lock().unwrap_or_else(|err| err.into_inner());
    if let Some(mut opened) = guard.take() {
        opened.dispose();
    }
}

unsafe fn read_open(
    in_ptr: *const u8,
    in_len: u32,
) -> Result<(String, f32, f32, ProjectionProfile), crate::AdapterError> {
    if in_ptr.is_null() {
        return Err(crate::AdapterError::Document("empty request".to_string()));
    }
    let bytes = unsafe { std::slice::from_raw_parts(in_ptr, in_len as usize) };
    let text =
        std::str::from_utf8(bytes).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let request: OpenRequest =
        serde_json::from_str(text).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let json = serde_json::to_string(&request.document)
        .map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let profile = match request.profile.as_deref() {
        None | Some("rectangles") => ProjectionProfile::Rectangles,
        Some("shapes") => ProjectionProfile::Shapes,
        Some(other) => {
            return Err(crate::AdapterError::Document(format!(
                "unknown projection profile {other}"
            )));
        }
    };
    Ok((json, request.width, request.height, profile))
}

unsafe fn write_out(out_ptr: *mut u32, out_len: *mut u32, json: &str) {
    let bytes = json.as_bytes();
    let len = u32::try_from(bytes.len()).unwrap_or(0);
    let ptr = unsafe { lh_alloc(len) };
    if ptr.is_null() || len == 0 {
        unsafe {
            out_ptr.write_unaligned(0);
            out_len.write_unaligned(0);
        }
        return;
    }
    unsafe {
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, len as usize);
        out_ptr.write_unaligned(ptr as usize as u32);
        out_len.write_unaligned(len);
    }
}

fn error_json(message: &str) -> String {
    serde_json::json!({ "ok": false, "error": message }).to_string()
}
