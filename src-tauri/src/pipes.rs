//! Pipes between the page and this PC: serial ports, UDP, named pipes, TCP, WebSocket, and a sim's own lists.
//! Nothing here knows what goes through them. Only this PC can be reached, no other computer.
use std::collections::HashMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::sync::{atomic::{AtomicU32, Ordering}, Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::{SinkExt, StreamExt};
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody as Body, Request};
use tauri::State;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::mpsc::{error::TryRecvError, unbounded_channel, UnboundedReceiver, UnboundedSender};
use tokio_tungstenite::tungstenite::Message;

pub struct Out { data: Vec<u8>, to: Option<SocketAddr> }
type Open = Arc<Mutex<HashMap<u32, UnboundedSender<Out>>>>;
/// Everything that is open. Dropping the sender ends the task that owns the pipe.
#[derive(Default)]
pub struct Pipes { next: AtomicU32, open: Open }
impl Pipes {
    fn add(&self) -> (u32, UnboundedReceiver<Out>, Open) {
        let (tx, rx) = unbounded_channel();
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        self.open.lock().unwrap().insert(id, tx);
        (id, rx, self.open.clone())
    }
}
type Res<T> = Result<T, String>;
fn text<E: std::fmt::Display>(e: E) -> String { e.to_string() }
/// Tells the page that the other side is gone
fn gone(id: u32, open: &Open, on: &Channel<Body>) {
    if open.lock().unwrap().remove(&id).is_some() { let _ = on.send(Body::Json("null".into())); }
}

/// "localhost:8086" or an address of this PC
pub fn here(address: &str) -> Res<SocketAddr> {
    let a: SocketAddr = address.replace("localhost", "127.0.0.1").parse().map_err(|_| format!("{address} is not an address"))?;
    if a.ip().is_loopback() || a.ip().is_multicast() { Ok(a) } else { Err(format!("{address} is not on this PC")) }
}

#[derive(serde::Serialize)]
pub struct Port { name: String, about: String, usb: Option<String> }
#[tauri::command(async)]
pub fn ports() -> Res<Vec<Port>> {
    Ok(serialport::available_ports().map_err(text)?.into_iter().map(|p| match p.port_type {
        serialport::SerialPortType::UsbPort(u) => Port { name: p.port_name, about: u.product.unwrap_or_default(), usb: Some(format!("{:04x}:{:04x}", u.vid, u.pid)) },
        _ => Port { name: p.port_name, about: String::new(), usb: None },
    }).collect())
}

/// One thread per port: sends what waits, then listens for at most 10 ms
#[tauri::command(async)]
pub fn serial_open(name: String, baud: u32, on: Channel<Body>, pipes: State<'_, Pipes>) -> Res<u32> {
    let mut port = serialport::new(&name, baud).timeout(Duration::from_millis(10)).dtr_on_open(true).open().map_err(text)?;
    let (id, mut rx, open) = pipes.add();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        'run: loop {
            loop {
                match rx.try_recv() {
                    Ok(out) => {
                        let (mut left, since) = (&out.data[..], Instant::now());
                        while !left.is_empty() {
                            match port.write(left) {
                                Ok(n) => left = &left[n..],
                                Err(e) if e.kind() == ErrorKind::TimedOut && since.elapsed() < Duration::from_secs(1) => {}
                                Err(_) => break 'run,
                            }
                        }
                    }
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => return,
                }
            }
            match port.read(&mut buf) {
                Ok(0) => {}
                Ok(n) => { let _ = on.send(Body::Raw(buf[..n].to_vec())); }
                Err(e) if e.kind() == ErrorKind::TimedOut => {}
                Err(_) => break,
            }
        }
        gone(id, &open, &on);
    });
    Ok(id)
}

/// Shares the port with other programs that listen to the same sim
#[tauri::command]
pub async fn udp_open(port: u16, group: Option<String>, on: Channel<Body>, pipes: State<'_, Pipes>) -> Res<u32> {
    let s = socket2::Socket::new(socket2::Domain::IPV4, socket2::Type::DGRAM, None).map_err(text)?;
    s.set_reuse_address(true).map_err(text)?;
    s.set_nonblocking(true).map_err(text)?;
    s.bind(&SocketAddr::V4(SocketAddrV4::new(if group.is_some() { Ipv4Addr::UNSPECIFIED } else { Ipv4Addr::LOCALHOST }, port)).into()).map_err(text)?;
    if let Some(g) = group {
        let g: Ipv4Addr = g.parse().map_err(text)?;
        let (any, own) = (s.join_multicast_v4(&g, &Ipv4Addr::UNSPECIFIED), s.join_multicast_v4(&g, &Ipv4Addr::LOCALHOST));
        if any.is_err() { own.map_err(text)?; }
    }
    let socket = tokio::net::UdpSocket::from_std(s.into()).map_err(text)?;
    let (id, mut rx, _) = pipes.add();
    tauri::async_runtime::spawn(async move {
        let mut buf = vec![0u8; 65536];
        loop {
            tokio::select! {
                out = rx.recv() => match out { Some(Out { data, to: Some(to) }) => { let _ = socket.send_to(&data, to).await; } Some(_) => {} None => return },
                // An error here only means that nobody listened to the last message
                got = socket.recv_from(&mut buf) => if let Ok((n, _)) = got { let _ = on.send(Body::Raw(buf[..n].to_vec())); },
            }
        }
    });
    Ok(id)
}

async fn pump<S: AsyncRead + AsyncWrite + Unpin>(mut s: S, id: u32, mut rx: UnboundedReceiver<Out>, open: Open, on: Channel<Body>) {
    let mut buf = vec![0u8; 65536];
    loop {
        tokio::select! {
            out = rx.recv() => match out { Some(o) => if s.write_all(&o.data).await.is_err() { break }, None => return },
            got = s.read(&mut buf) => match got { Ok(n) if n > 0 => { let _ = on.send(Body::Raw(buf[..n].to_vec())); } _ => break },
        }
    }
    gone(id, &open, &on);
}
/// A named pipe of this PC (\\.\pipe\…) or host:port
#[tauri::command]
pub async fn stream_open(address: String, on: Channel<Body>, pipes: State<'_, Pipes>) -> Res<u32> {
    if address.starts_with(r"\\.\pipe\") {
        let s = tokio::net::windows::named_pipe::ClientOptions::new().open(&address).map_err(text)?;
        let (id, rx, open) = pipes.add();
        tauri::async_runtime::spawn(pump(s, id, rx, open, on));
        return Ok(id);
    }
    let s = tokio::net::TcpStream::connect(here(&address)?).await.map_err(text)?;
    s.set_nodelay(true).map_err(text)?;
    let (id, rx, open) = pipes.add();
    tauri::async_runtime::spawn(pump(s, id, rx, open, on));
    Ok(id)
}

/// ws://localhost:8086/… Text both ways
#[tauri::command]
pub async fn socket_open(url: String, on: Channel<Body>, pipes: State<'_, Pipes>) -> Res<u32> {
    let rest = url.strip_prefix("ws://").ok_or("only ws://")?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let to = here(host)?;
    let stream = tokio::net::TcpStream::connect(to).await.map_err(text)?;
    let (mut s, _) = tokio_tungstenite::client_async(format!("ws://{to}/{path}"), stream).await.map_err(text)?;
    let (id, mut rx, open) = pipes.add();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                out = rx.recv() => match out {
                    Some(o) => if s.send(Message::text(String::from_utf8_lossy(&o.data).into_owned())).await.is_err() { break },
                    None => { let _ = s.close(None).await; return }
                },
                got = s.next() => match got {
                    Some(Ok(Message::Text(t))) => { let _ = on.send(Body::Json(serde_json::to_string(t.as_str()).unwrap_or_default())); }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    Some(Ok(_)) => {}
                },
            }
        }
        gone(id, &open, &on);
    });
    Ok(id)
}

/// Raw bytes in the body; which pipe, and for UDP where to, in the headers
#[tauri::command]
pub fn send(request: Request<'_>, pipes: State<'_, Pipes>) -> Res<()> {
    let head = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok());
    let id: u32 = head("pipe").and_then(|v| v.parse().ok()).ok_or("which pipe?")?;
    let to = head("to").map(here).transpose()?;
    let InvokeBody::Raw(data) = request.body() else { return Err("only bytes".into()) };
    if let Some(tx) = pipes.open.lock().unwrap().get(&id) { let _ = tx.send(Out { data: data.clone(), to }); }
    Ok(())
}
#[tauri::command]
pub fn close(id: u32, pipes: State<'_, Pipes>) { pipes.open.lock().unwrap().remove(&id); }
/// The page was loaded anew: nobody is left to listen
#[tauri::command]
pub fn close_all(pipes: State<'_, Pipes>) { pipes.open.lock().unwrap().clear(); }

#[derive(serde::Serialize)]
pub struct Answer { status: u16, body: serde_json::Value }
#[tauri::command(async)]
pub fn json(url: String) -> Res<Option<Answer>> {
    let rest = url.strip_prefix("http://").ok_or("only http://")?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(5))).http_status_as_error(false).build().into();
    let Ok(mut got) = agent.get(format!("http://{}/{path}", here(host)?)).header("Accept", "application/json").call() else { return Ok(None) };
    let body = got.body_mut().with_config().limit(200_000_000).read_to_string().unwrap_or_default();
    Ok(Some(Answer { status: got.status().as_u16(), body: serde_json::from_str(&body).unwrap_or(serde_json::Value::Null) }))
}

/// "dcs-bios/F4U-1D.json" from Saved Games. Nothing else can be read.
pub fn list_name(name: &str) -> Option<&str> {
    let n = name.strip_prefix("dcs-bios/")?;
    (n.ends_with(".json") && n.chars().all(|c| c.is_alphanumeric() || " ._-+()".contains(c)) && !n.contains("..")).then_some(n)
}
#[tauri::command(async)]
pub fn list(name: String) -> Option<String> {
    let (file, home) = (list_name(&name)?, std::env::var("USERPROFILE").ok()?);
    ["DCS", "DCS.openbeta"].iter().find_map(|d| std::fs::read_to_string(format!(r"{home}\Saved Games\{d}\Scripts\DCS-BIOS\doc\json\{file}")).ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_this_pc() {
        assert!(here("localhost:8086").is_ok() && here("127.0.0.1:7778").is_ok() && here("239.255.50.10:5010").is_ok());
        assert!(here("192.168.1.5:80").is_err() && here("example.com:80").is_err());
    }
    #[test]
    fn only_the_lists() {
        assert_eq!(list_name("dcs-bios/F-16C_50.json"), Some("F-16C_50.json"));
        for bad in ["dcs-bios/../x.json", r"dcs-bios/a\b.json", "dcs-bios/a/b.json", "x.json", "dcs-bios/x.txt"] { assert_eq!(list_name(bad), None, "{bad}"); }
    }
}
