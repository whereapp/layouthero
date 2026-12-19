//! Single-threaded WASM host. One session lives in the module; `lh_dispose`
//! drops it. Pointers are byte offsets into the exported `memory`.

use crate::projection::{NodeChange, ProjectionProfile, ProjectionSession};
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

#[derive(Deserialize)]
struct ProjectRequest {
    document: Value,
    width: f32,
    height: f32,
    #[serde(default)]
    profile: Option<String>,
    #[serde(default)]
    raster: Option<bool>,
}

fn parse_profile(raw: Option<&str>) -> Result<ProjectionProfile, crate::AdapterError> {
    match raw {
        None | Some("rectangles") => Ok(ProjectionProfile::Rectangles),
        Some("shapes") => Ok(ProjectionProfile::Shapes),
        Some(other) => Err(crate::AdapterError::Document(format!(
            "unknown projection profile {other}"
        ))),
    }
}

/// Memory offset and length of the session-owned RGBA buffer, or `(0, 0)` when
/// the session has not been rasterized. The buffer stays owned by the session;
/// the host must not free it and must re-read it after any memory growth (PF05).
fn rgba_ptr_len(session: &ProjectionSession) -> (u32, u32) {
    match session.rgba() {
        Ok(buf) if !buf.is_empty() => (buf.as_ptr() as usize as u32, buf.len() as u32),
        _ => (0, 0),
    }
}

fn frame_response(session: &ProjectionSession) -> Result<String, crate::AdapterError> {
    let frame = session.frame_json()?;
    let mut value: Value =
        serde_json::from_str(&frame).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let (ptr, len) = rgba_ptr_len(session);
    value["rgbaPtr"] = serde_json::json!(ptr);
    value["rgbaLen"] = serde_json::json!(len);
    Ok(value.to_string())
}

/// Interaction-path projection (PF04/PF05). Replaces the session with a
/// projection of `{ "document", "width", "height", "profile"?, "raster"? }`.
/// The response is metadata JSON plus `rgbaPtr`/`rgbaLen` describing the
/// session-owned pixel buffer; no base64 and no PNG are produced. With
/// `"raster": false` the display list is built but `rgbaLen` is 0 until
/// [`lh_raster`] runs, letting a host time layout and raster separately.
///
/// # Safety
/// `in_ptr` must address `in_len` readable bytes. `out_ptr` and `out_len` must
/// be writable and 4-byte aligned.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_project(
    in_ptr: *const u8,
    in_len: u32,
    out_ptr: *mut u32,
    out_len: *mut u32,
) -> i32 {
    let parsed = unsafe { read_project(in_ptr, in_len) };
    let mut guard = session().lock().unwrap_or_else(|err| err.into_inner());
    if let Some(mut previous) = guard.take() {
        previous.dispose();
    }
    match parsed.and_then(|(json, width, height, profile, raster)| {
        ProjectionSession::open_frame(&json, width, height, profile, raster)
    }) {
        Ok(opened) => {
            let json = match frame_response(&opened) {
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

/// Rasterize the live session's pending display list into its owned RGBA
/// buffer (PF04/PF05). Returns metadata JSON plus `rgbaPtr`/`rgbaLen`.
///
/// # Safety
/// `out_ptr` and `out_len` must be writable and 4-byte aligned.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_raster(out_ptr: *mut u32, out_len: *mut u32) -> i32 {
    let mut guard = session().lock().unwrap_or_else(|err| err.into_inner());
    let Some(opened) = guard.as_mut() else {
        unsafe { write_out(out_ptr, out_len, &error_json("session disposed")) };
        return 1;
    };
    opened.rasterize_pending();
    match frame_response(opened) {
        Ok(json) => {
            unsafe { write_out(out_ptr, out_len, &json) };
            0
        }
        Err(err) => {
            unsafe { write_out(out_ptr, out_len, &error_json(&err.to_string())) };
            1
        }
    }
}

#[derive(Deserialize)]
struct PatchRequest {
    #[serde(rename = "baseRevision")]
    base_revision: u64,
    revision: u64,
    width: f32,
    height: f32,
    #[serde(default)]
    profile: Option<String>,
    #[serde(default)]
    changes: Vec<NodeChange>,
}

/// Incremental revision + field diff upload (PF06). Applies
/// `{ "baseRevision", "revision", "width", "height", "profile"?, "changes" }`
/// to the retained document instead of re-sending the full document. A missing
/// or mismatched base revision is rejected so the host falls back to a full
/// sync; the live session keeps its last correct content on rejection.
///
/// # Safety
/// `in_ptr` must address `in_len` readable bytes. `out_ptr` and `out_len` must
/// be writable and 4-byte aligned.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lh_patch(
    in_ptr: *const u8,
    in_len: u32,
    out_ptr: *mut u32,
    out_len: *mut u32,
) -> i32 {
    let parsed = unsafe { read_patch(in_ptr, in_len) };
    let mut guard = session().lock().unwrap_or_else(|err| err.into_inner());
    let Some(opened) = guard.as_mut() else {
        unsafe { write_out(out_ptr, out_len, &error_json("session disposed")) };
        return 1;
    };
    let result = parsed.and_then(|request| {
        let profile = parse_profile(request.profile.as_deref())?;
        opened.patch(
            request.base_revision,
            request.revision,
            request.width,
            request.height,
            profile,
            &request.changes,
        )
    });
    match result {
        Ok(()) => match frame_response(opened) {
            Ok(json) => {
                unsafe { write_out(out_ptr, out_len, &json) };
                0
            }
            Err(err) => {
                unsafe { write_out(out_ptr, out_len, &error_json(&err.to_string())) };
                1
            }
        },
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

unsafe fn read_project(
    in_ptr: *const u8,
    in_len: u32,
) -> Result<(String, f32, f32, ProjectionProfile, bool), crate::AdapterError> {
    if in_ptr.is_null() {
        return Err(crate::AdapterError::Document("empty request".to_string()));
    }
    let bytes = unsafe { std::slice::from_raw_parts(in_ptr, in_len as usize) };
    let text =
        std::str::from_utf8(bytes).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let request: ProjectRequest =
        serde_json::from_str(text).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let json = serde_json::to_string(&request.document)
        .map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    let profile = parse_profile(request.profile.as_deref())?;
    Ok((
        json,
        request.width,
        request.height,
        profile,
        request.raster.unwrap_or(true),
    ))
}

unsafe fn read_patch(
    in_ptr: *const u8,
    in_len: u32,
) -> Result<PatchRequest, crate::AdapterError> {
    if in_ptr.is_null() {
        return Err(crate::AdapterError::Document("empty request".to_string()));
    }
    let bytes = unsafe { std::slice::from_raw_parts(in_ptr, in_len as usize) };
    let text =
        std::str::from_utf8(bytes).map_err(|err| crate::AdapterError::Document(err.to_string()))?;
    serde_json::from_str(text).map_err(|err| crate::AdapterError::Document(err.to_string()))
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
