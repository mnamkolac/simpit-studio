//! Compile and upload through arduino-cli, kept in a folder of its own: an Arduino IDE on this PC is not touched.
//! Does the same as tools/setup-arduino.mjs, with the same pinned versions and checksums (firmware/versions.json).
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use sha2::{Digest, Sha256};
use tauri::ipc::Channel;

const PINS: &str = include_str!("../../firmware/versions.json");
type Res<T> = Result<T, String>;
fn text<E: std::fmt::Display>(e: E) -> String { e.to_string() }
fn pins() -> serde_json::Value { serde_json::from_str(PINS).expect("versions.json") }

/// SIMPIT_ARDUINO points to another folder, for the tests
fn home() -> Res<PathBuf> {
    if let Ok(d) = std::env::var("SIMPIT_ARDUINO") { return Ok(d.into()); }
    Ok(PathBuf::from(std::env::var("LOCALAPPDATA").map_err(text)?).join("SimPit IO Studio").join("arduino"))
}
fn system(exe: &str) -> PathBuf { PathBuf::from(std::env::var("SystemRoot").unwrap_or(r"C:\Windows".into())).join("System32").join(exe) }

/// Runs a program without a window. Every line goes to the page as it comes; the text comes back.
fn run(exe: &Path, args: &[&str], on: Option<&Channel<String>>) -> Res<String> {
    let mut child = Command::new(exe).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).creation_flags(0x0800_0000).spawn().map_err(|e| format!("{}: {e}", exe.display()))?;
    let (out, mut err) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
    let errors = std::thread::spawn(move || { let mut t = Vec::new(); let _ = err.read_to_end(&mut t); String::from_utf8_lossy(&t).into_owned() });
    let mut all = String::new();
    for line in BufReader::new(out).split(b'\n').map_while(Result::ok) {
        let line = String::from_utf8_lossy(&line).trim_end().to_string();
        if let Some(on) = on { let _ = on.send(line.clone()); }
        all.push_str(&line);
        all.push('\n');
    }
    let errors = errors.join().unwrap_or_default();
    if child.wait().map_err(text)?.success() { return Ok(all); }
    Err(if errors.trim().is_empty() { all } else { errors }.trim().to_string())
}
fn cli(dir: &Path, args: &[&str], on: Option<&Channel<String>>) -> Res<String> {
    let config = dir.join("arduino-cli.yaml");
    run(&dir.join("arduino-cli.exe"), &[&["--config-file", &config.to_string_lossy()], args].concat(), on)
}
fn has(dir: &Path, args: &[&str], ok: impl Fn(&serde_json::Value) -> bool) -> bool {
    cli(dir, args, None).ok().and_then(|t| serde_json::from_str(&t).ok()).is_some_and(|v| ok(&v))
}
fn core_there(dir: &Path) -> bool {
    let want = pins()["core"].clone();
    has(dir, &["core", "list", "--json"], |v| v["platforms"].as_array().is_some_and(|l| l.iter().any(|c| c["id"] == "arduino:avr" && c["installed_version"] == want)))
}
fn library_there(dir: &Path, name: &str, version: &serde_json::Value) -> bool {
    has(dir, &["lib", "list", "--json"], |v| v["installed_libraries"].as_array().is_some_and(|l| l.iter().any(|x| x["library"]["name"] == name && x["library"]["version"] == *version)))
}
fn wanted() -> Vec<(String, serde_json::Value)> { pins()["libraries"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), v.clone())).collect() }

/// Is everything there, at the right versions?
#[tauri::command(async)]
pub fn tools_ready() -> Res<bool> {
    let dir = home()?;
    Ok(dir.join("arduino-cli.exe").exists() && core_there(&dir) && wanted().iter().all(|(n, v)| library_there(&dir, n, v))
        && pins()["fromGitHub"].as_object().unwrap().iter().all(|(n, l)| checksum(&dir.join("user/libraries").join(n)).is_ok_and(|s| l["sha256"] == s)))
}

fn download(url: &str, to: &Path, on: &Channel<String>) -> Res<Vec<u8>> {
    let _ = on.send(format!("Downloading {url}"));
    run(&system("curl.exe"), &["-fsSL", "--retry", "2", "-o", &to.to_string_lossy(), url], None)?;
    std::fs::read(to).map_err(text)
}
fn hex(d: impl AsRef<[u8]>) -> String { d.as_ref().iter().map(|b| format!("{b:02x}")).collect() }
/// Over the files the compiler reads, line ends as \n: the same sum as in tools/setup-arduino.mjs
fn checksum(lib: &Path) -> Res<String> {
    fn walk(dir: &Path, name: &str, out: &mut BTreeMap<Vec<u16>, PathBuf>) -> std::io::Result<()> {
        for e in std::fs::read_dir(dir)? {
            let (e, n) = { let e = e?; let n = format!("{name}/{}", e.file_name().to_string_lossy()); (e, n) };
            if e.file_type()?.is_dir() { walk(&e.path(), &n, out)?; } else if n.rsplit('.').next().is_some_and(|x| x.len() < n.len() && x.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')) { out.insert(n.encode_utf16().collect(), e.path()); }
        }
        Ok(())
    }
    let mut files = BTreeMap::new();
    walk(&lib.join("src"), "src", &mut files).map_err(text)?;
    let mut sum = Sha256::new();
    for (name, path) in std::iter::once(("library.properties".to_string(), lib.join("library.properties"))).chain(files.into_iter().map(|(n, p)| (String::from_utf16_lossy(&n), p))) {
        sum.update(format!("{name}\0"));
        sum.update(String::from_utf8_lossy(&std::fs::read(path).map_err(text)?).replace("\r\n", "\n"));
    }
    Ok(hex(sum.finalize()))
}

/// Downloads what is missing, about 200 MB on disk. Only when the builder presses the button.
#[tauri::command(async)]
pub fn tools_setup(on: Channel<String>) -> Res<()> {
    let (dir, pins) = (home()?, pins());
    let tar = |zip: &Path, to: &Path, strip: &str| run(&system("tar.exe"), &["-xf", &zip.to_string_lossy(), "-C", &to.to_string_lossy(), "--strip-components", strip], None);
    std::fs::create_dir_all(dir.join("downloads")).map_err(text)?;
    let sub = |n: &str| serde_json::to_string(&dir.join(n).to_string_lossy()).unwrap();
    std::fs::write(dir.join("arduino-cli.yaml"), format!("directories:\n  data: {}\n  downloads: {}\n  user: {}\nlibrary:\n  enable_unsafe_install: false\n", sub("data"), sub("downloads"), sub("user"))).map_err(text)?;
    let version = pins["arduinoCli"]["version"].as_str().unwrap();
    if !cli(&dir, &["version"], None).is_ok_and(|t| t.contains(version)) {
        let zip = dir.join("downloads").join("cli.zip");
        let sum = hex(Sha256::digest(download(&format!("https://downloads.arduino.cc/arduino-cli/arduino-cli_{version}_Windows_64bit.zip"), &zip, &on)?));
        if pins["arduinoCli"]["sha256"] != sum { return Err(format!("arduino-cli has the checksum {sum}, which is not the expected one. Not installed.")); }
        tar(&zip, &dir, "0")?;
        let _ = std::fs::remove_file(zip);
    }
    if !core_there(&dir) {
        cli(&dir, &["core", "update-index"], Some(&on))?;
        cli(&dir, &["core", "install", &format!("arduino:avr@{}", pins["core"].as_str().unwrap())], Some(&on))?;
    }
    for (name, version) in wanted() {
        if library_there(&dir, &name, &version) { continue; }
        cli(&dir, &["lib", "update-index"], Some(&on))?;
        cli(&dir, &["lib", "install", &format!("{name}@{}", version.as_str().unwrap()), "--no-deps"], Some(&on))?;
    }
    for (name, l) in pins["fromGitHub"].as_object().unwrap() {
        let lib = dir.join("user").join("libraries").join(name);
        if checksum(&lib).is_ok_and(|s| l["sha256"] == s) { continue; }
        let (zip, tmp) = (dir.join("downloads").join(format!("{name}.zip")), dir.join("downloads").join(name));
        download(&format!("https://github.com/{}/archive/refs/tags/{}.zip", l["repo"].as_str().unwrap(), l["tag"].as_str().unwrap()), &zip, &on)?;
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).map_err(text)?;
        tar(&zip, &tmp, "1")?;
        let sum = checksum(&tmp)?;
        if l["sha256"] != sum { return Err(format!("{name} has the checksum {sum}, which is not the expected one. Not installed.")); }
        let _ = std::fs::remove_dir_all(&lib);
        std::fs::create_dir_all(lib.parent().unwrap()).map_err(text)?;
        std::fs::rename(&tmp, &lib).map_err(text)?;
    }
    let _ = on.send("Ready.".into());
    Ok(())
}

#[derive(serde::Deserialize)]
pub struct SketchFile { path: String, text: String }
/// "FRONT/FRONT.ino": one folder, plain names
pub fn sketch_path(p: &str) -> Option<(&str, &str)> {
    let (dir, file) = p.split_once('/')?;
    let plain = |t: &str| !t.is_empty() && !t.starts_with('.') && t.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    (plain(dir) && plain(file)).then_some((dir, file))
}
/// Compiles a sketch, and sends it to the board when a port is given. The last lines of what the compiler says come back.
#[tauri::command(async)]
pub fn sketch(files: Vec<SketchFile>, fqbn: String, port: Option<String>, on: Channel<String>) -> Res<String> {
    let dir = home()?;
    let folder = files.first().and_then(|f| sketch_path(&f.path)).ok_or("no sketch")?.0.to_string();
    let at = dir.join("sketches").join(&folder);
    let _ = std::fs::remove_dir_all(&at);
    std::fs::create_dir_all(&at).map_err(text)?;
    for f in &files {
        let (d, name) = sketch_path(&f.path).filter(|(d, _)| *d == folder).ok_or_else(|| format!("{} is not a file of this sketch", f.path))?;
        std::fs::write(dir.join("sketches").join(d).join(name), &f.text).map_err(text)?;
    }
    if !fqbn.chars().all(|c| c.is_ascii_alphanumeric() || ":=,_".contains(c)) { return Err(format!("{fqbn} is not a board name")); }
    let at = at.to_string_lossy().into_owned();
    let mut args = vec!["compile", "--fqbn", &fqbn];
    if let Some(p) = &port {
        if !p.starts_with("COM") || !p[3..].chars().all(|c| c.is_ascii_digit()) { return Err(format!("{p} is not a port")); }
        args.extend(["--upload", "--port", p]);
    }
    args.push(&at);
    cli(&dir, &args, Some(&on))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn plain_names_only() {
        assert_eq!(sketch_path("FRONT/FRONT.ino"), Some(("FRONT", "FRONT.ino")));
        for bad in ["x.ino", "../x.ino", "a/../b", "a/b/c.h", r"a\b/c.h", "a/.x", "C:/x"] { assert!(sketch_path(bad).is_none(), "{bad}"); }
    }
    #[test]
    fn the_same_checksum_as_the_setup_script() {
        let lib = Path::new(env!("CARGO_MANIFEST_DIR")).join("../.arduino/user/libraries/Joystick");
        if lib.exists() { assert_eq!(pins()["fromGitHub"]["Joystick"]["sha256"], checksum(&lib).unwrap()); }
    }
}
