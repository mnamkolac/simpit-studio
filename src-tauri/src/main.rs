// The Windows app: the same page as dist/index.html, plus pipes to boards and sims, and arduino-cli.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod arduino;
mod pipes;

fn main() {
    tauri::Builder::default()
        .manage(pipes::Pipes::default())
        .invoke_handler(tauri::generate_handler![
            pipes::ports, pipes::serial_open, pipes::udp_open, pipes::stream_open, pipes::socket_open, pipes::send, pipes::close, pipes::close_all, pipes::json, pipes::list,
            arduino::tools_ready, arduino::tools_setup, arduino::sketch
        ])
        .run(tauri::generate_context!())
        .expect("the window could not be opened");
}