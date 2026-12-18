//! Headless projection CLI for the M1-04 rectangle subset.
//! EXPERIMENTAL, NOT FOR PRODUCTION.

use lh_adapter::{ProjectionProfile, ProjectionSession};
use std::env;
use std::fs;
use std::process::ExitCode;
use std::time::Instant;

fn main() -> ExitCode {
    let mut args = env::args().skip(1);
    let Some(command) = args.next() else {
        usage();
        return ExitCode::from(2);
    };
    if command != "project" {
        usage();
        return ExitCode::from(2);
    }
    match project(args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("lh-adapter: {err}");
            ExitCode::from(1)
        }
    }
}

fn project(args: impl Iterator<Item = String>) -> Result<(), String> {
    let mut document = None;
    let mut width = None;
    let mut height = None;
    let mut png = None;
    let mut rgba = None;
    let mut scene = None;
    let mut profile = ProjectionProfile::Rectangles;
    let mut tokens = args;
    while let Some(flag) = tokens.next() {
        let value = tokens
            .next()
            .ok_or_else(|| format!("missing value for {flag}"))?;
        match flag.as_str() {
            "--document" => document = Some(value),
            "--width" => width = Some(parse_css_px(&value)?),
            "--height" => height = Some(parse_css_px(&value)?),
            "--png" => png = Some(value),
            "--rgba" => rgba = Some(value),
            "--scene" => scene = Some(value),
            "--profile" => {
                profile = match value.as_str() {
                    "rectangles" => ProjectionProfile::Rectangles,
                    "shapes" => ProjectionProfile::Shapes,
                    other => return Err(format!("unknown profile {other}")),
                };
            }
            other => return Err(format!("unknown argument {other}")),
        }
    }
    let document = document.ok_or("missing --document")?;
    let width = width.ok_or("missing --width")?;
    let height = height.ok_or("missing --height")?;
    let json = fs::read_to_string(&document).map_err(|err| err.to_string())?;
    let started = Instant::now();
    let session = ProjectionSession::open_profile(&json, width, height, profile)
        .map_err(|err| err.to_string())?;
    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
    if let Some(path) = png {
        fs::write(path, session.png().map_err(|err| err.to_string())?)
            .map_err(|err| err.to_string())?;
    }
    if let Some(path) = rgba {
        fs::write(path, session.rgba().map_err(|err| err.to_string())?)
            .map_err(|err| err.to_string())?;
    }
    if let Some(path) = scene {
        let body = serde_json::to_string_pretty(
            &serde_json::from_str::<serde_json::Value>(
                &session.scene_json().map_err(|err| err.to_string())?,
            )
            .map_err(|err| err.to_string())?,
        )
        .map_err(|err| err.to_string())?;
        fs::write(path, body).map_err(|err| err.to_string())?;
    }
    eprintln!("elapsed_ms {elapsed_ms:.3}");
    Ok(())
}

fn parse_css_px(value: &str) -> Result<f32, String> {
    value
        .parse::<f32>()
        .map_err(|err| format!("invalid CSS px {value}: {err}"))
}

fn usage() {
    eprintln!(
        "usage: lh-adapter project --document FILE --width CSS_PX --height CSS_PX [--profile rectangles|shapes] [--png FILE] [--rgba FILE] [--scene FILE]"
    );
}
