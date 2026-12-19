#![deny(clippy::all)]

#[macro_use]
extern crate napi_derive;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use napi::bindgen_prelude::*;
use nix::fcntl::OFlag;
#[cfg(not(target_os = "linux"))]
use nix::sys::mman::{mmap, munmap, MapFlags, ProtFlags};
use nix::sys::mman::{shm_open, shm_unlink};
use nix::sys::stat::Mode;
use nix::unistd::ftruncate;
#[cfg(target_os = "linux")]
use std::cell::RefCell;
#[cfg(target_os = "linux")]
use std::io::Write as _;

#[cfg(target_os = "linux")]
thread_local! {
  // Reuse the heap staging buffer across short-lived ShmGraphicBuffer instances
  // (e.g. fallback replace() allocates a new wrapper per frame for retain/unlink tracking).
  static SCRATCH: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}
#[cfg(not(target_os = "linux"))]
use std::num::NonZeroUsize;
#[cfg(not(target_os = "linux"))]
use std::os::fd::IntoRawFd;
use std::time::{SystemTime, UNIX_EPOCH};

mod term;
pub use term::*;
mod input;
pub use input::*;

#[napi(object)]
pub struct DirtyRect {
  pub x: u32,
  pub y: u32,
  pub width: u32,
  pub height: u32,
}

fn new_segment_name() -> (String, String) {
  let timestamp = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .unwrap()
    .as_nanos();

  // Convert timestamp to hex, keeping the least significant (most unique) digits
  let hex = format!("{:x}", timestamp);
  let significant_part = if hex.len() > 23 {
    &hex[hex.len() - 23..]
  } else {
    &hex
  };
  let name = format!("/awrit_{}", significant_part);
  let name_base64 = BASE64.encode(name.as_bytes());
  (name, name_base64)
}

#[napi(custom_finalize)]
pub struct ShmGraphicBuffer {
  name: String,
  name_base64: String,
  size: u32,
  #[cfg(target_os = "linux")]
  scratch: Vec<u8>,
  #[cfg(target_os = "linux")]
  last_solid: Option<[u8; 4]>,
  #[cfg(not(target_os = "linux"))]
  fd: Option<std::os::unix::io::RawFd>,
  #[cfg(not(target_os = "linux"))]
  ptr: Option<std::ptr::NonNull<std::ffi::c_void>>,
}

impl ObjectFinalize for ShmGraphicBuffer {
  #[cfg(target_os = "linux")]
  fn finalize(mut self, mut _env: Env) -> Result<()> {
    if !self.scratch.is_empty() {
      let buf = std::mem::take(&mut self.scratch);
      SCRATCH.with(|cell| {
        let mut pool = cell.borrow_mut();
        if buf.capacity() >= pool.capacity() {
          // Keep bytes initialized so the next full-frame write avoids a redundant memset(0).
          *pool = buf;
        }
      });
    }
    let _ = shm_unlink(self.name());
    Ok(())
  }

  #[cfg(not(target_os = "linux"))]
  fn finalize(self, mut _env: Env) -> Result<()> {
    if let Some(ptr) = self.ptr {
      unsafe {
        munmap(ptr, self.size as usize).ok();
      }
    }
    if let Some(fd) = self.fd {
      nix::unistd::close(fd).ok();
    }
    let _ = shm_unlink(self.name());
    Ok(())
  }
}

#[napi]
impl ShmGraphicBuffer {
  /// Creates a new shared memory buffer with a unique name with the provided size
  #[napi(constructor)]
  pub fn new(size: u32) -> Self {
    let (name, name_base64) = new_segment_name();

    Self {
      name,
      name_base64,
      size,
      #[cfg(target_os = "linux")]
      scratch: Vec::new(),
      #[cfg(target_os = "linux")]
      last_solid: None,
      #[cfg(not(target_os = "linux"))]
      fd: None,
      #[cfg(not(target_os = "linux"))]
      ptr: None,
    }
  }

  #[cfg(target_os = "linux")]
  fn ensure_scratch(&mut self, zero_if_reused: bool) -> &mut [u8] {
    let target = self.size as usize;
    if self.scratch.len() != target {
      let mut reused = false;
      if self.scratch.is_empty() {
        SCRATCH.with(|cell| {
          let mut pool = cell.borrow_mut();
          if pool.capacity() >= target {
            self.scratch = std::mem::take(&mut *pool);
            reused = true;
          }
        });
      }
      if reused && zero_if_reused {
        let clear_len = self.scratch.len().min(target);
        self.scratch[..clear_len].fill(0);
      }
      self.scratch.resize(target, 0);
      self.last_solid = None;
    }
    &mut self.scratch
  }

  /// Linux fast path: write() to tmpfs avoids per-frame mmap/munmap page faults and TLB shootdowns.
  #[cfg(target_os = "linux")]
  fn publish_bytes(&mut self, bytes: &[u8]) -> napi::Result<()> {
    let (name, name_base64) = new_segment_name();
    let result = (|| {
      let fd = shm_open(
        name.as_str(),
        OFlag::O_CREAT | OFlag::O_EXCL | OFlag::O_RDWR,
        Mode::S_IRUSR | Mode::S_IWUSR,
      )
      .map_err(|e| napi::Error::from_reason(format!("Failed to open shared memory: {}", e)))?;
      let mut file = std::fs::File::from(fd);
      file
        .write_all(bytes)
        .map_err(|e| napi::Error::from_reason(format!("Failed to write shared memory: {}", e)))?;
      Ok(())
    })();
    if let Err(error) = result {
      let _ = shm_unlink(name.as_str());
      return Err(error);
    }
    self.name = name;
    self.name_base64 = name_base64;
    Ok(())
  }

  #[cfg(target_os = "linux")]
  fn publish_scratch(&mut self) -> napi::Result<()> {
    let (name, name_base64) = new_segment_name();
    let result = (|| {
      let fd = shm_open(
        name.as_str(),
        OFlag::O_CREAT | OFlag::O_EXCL | OFlag::O_RDWR,
        Mode::S_IRUSR | Mode::S_IWUSR,
      )
      .map_err(|e| napi::Error::from_reason(format!("Failed to open shared memory: {}", e)))?;
      let mut file = std::fs::File::from(fd);
      file
        .write_all(&self.scratch)
        .map_err(|e| napi::Error::from_reason(format!("Failed to write shared memory: {}", e)))?;
      Ok(())
    })();
    if let Err(error) = result {
      let _ = shm_unlink(name.as_str());
      return Err(error);
    }
    self.name = name;
    self.name_base64 = name_base64;
    Ok(())
  }

  #[cfg(not(target_os = "linux"))]
  fn ensure_mapped(&mut self, preserve_previous: bool) -> napi::Result<*mut u8> {
    // Each transfer needs a fresh name: Kitty can unlink a previous transfer
    // after a later write, and must still be able to open both images.
    let (name, name_base64) = new_segment_name();
    let mapping = (|| {
      let fd = shm_open(
        name.as_str(),
        OFlag::O_CREAT | OFlag::O_EXCL | OFlag::O_RDWR,
        Mode::S_IRUSR | Mode::S_IWUSR,
      )
      .map_err(|e| napi::Error::from_reason(format!("Failed to open shared memory: {}", e)))?;

      ftruncate(&fd, self.size as i64).map_err(|e| {
        napi::Error::from_reason(format!("Failed to truncate shared memory: {}", e))
      })?;

      let size = NonZeroUsize::new(self.size as usize)
        .ok_or_else(|| napi::Error::from_reason("Size must be non-zero"))?;

      let ptr = unsafe {
        mmap(
          None,
          size,
          ProtFlags::PROT_READ | ProtFlags::PROT_WRITE,
          MapFlags::MAP_SHARED,
          &fd,
          0,
        )
        .map_err(|e| napi::Error::from_reason(format!("Failed to mmap shared memory: {}", e)))?
      };
      Ok((fd, ptr))
    })();
    let (fd, ptr) = match mapping {
      Ok(mapping) => mapping,
      Err(error) => {
        let _ = shm_unlink(name.as_str());
        return Err(error);
      }
    };

    if let Some(previous) = self.ptr {
      unsafe {
        // A recreated segment starts empty; partial updates need the old pixels.
        if preserve_previous {
          std::ptr::copy_nonoverlapping(
            previous.as_ptr() as *const u8,
            ptr.as_ptr() as *mut u8,
            self.size as usize,
          );
        }
        munmap(previous, self.size as usize).ok();
      }
    }
    if let Some(previous) = self.fd.take() {
      nix::unistd::close(previous).ok();
    }

    self.name = name;
    self.name_base64 = name_base64;
    self.fd = Some(fd.into_raw_fd());
    self.ptr = Some(ptr);

    Ok(ptr.as_ptr() as *mut u8)
  }

  /// Returns a reference to the shared memory name
  pub fn name(&self) -> &str {
    &self.name
  }

  /// Returns the shared memory name as a base64 encoded string
  #[napi(getter)]
  pub fn name_base64(&self) -> String {
    self.name_base64.clone()
  }

  /// Creates and truncates a fresh shared memory segment to the configured size (zero-filled by POSIX).
  #[napi]
  pub fn write_empty(&mut self) -> napi::Result<()> {
    let (name, name_base64) = new_segment_name();
    let result = (|| {
      let fd = shm_open(
        name.as_str(),
        OFlag::O_CREAT | OFlag::O_EXCL | OFlag::O_RDWR,
        Mode::S_IRUSR | Mode::S_IWUSR,
      )
      .map_err(|e| napi::Error::from_reason(format!("Failed to open shared memory: {}", e)))?;
      ftruncate(&fd, self.size as i64).map_err(|e| {
        napi::Error::from_reason(format!("Failed to truncate shared memory: {}", e))
      })?;
      Ok(())
    })();
    if let Err(error) = result {
      let _ = shm_unlink(name.as_str());
      return Err(error);
    }
    #[cfg(not(target_os = "linux"))]
    {
      if let Some(previous) = self.ptr.take() {
        unsafe {
          munmap(previous, self.size as usize).ok();
        }
      }
      if let Some(previous) = self.fd.take() {
        nix::unistd::close(previous).ok();
      }
    }
    self.name = name;
    self.name_base64 = name_base64;
    Ok(())
  }

  /// Creates a fresh shared memory segment filled with a single RGBA color.
  #[napi]
  pub fn write_solid(&mut self, r: u8, g: u8, b: u8, a: u8) -> napi::Result<()> {
    if !self.size.is_multiple_of(4) {
      return Err(napi::Error::from_reason("Buffer size must be a multiple of 4 bytes"));
    }
    let pixel = [r, g, b, a];
    #[cfg(target_os = "linux")]
    {
      if self.last_solid != Some(pixel) || self.scratch.len() != self.size as usize {
        let dst_slice = self.ensure_scratch(false);
        for chunk in dst_slice.chunks_exact_mut(4) {
          chunk.copy_from_slice(&pixel);
        }
        self.last_solid = Some(pixel);
      }
      return self.publish_scratch();
    }
    #[cfg(not(target_os = "linux"))]
    {
      let ptr = self.ensure_mapped(false)?;
      let dst_slice = unsafe { std::slice::from_raw_parts_mut(ptr, self.size as usize) };
      for chunk in dst_slice.chunks_exact_mut(4) {
        chunk.copy_from_slice(&pixel);
      }
      Ok(())
    }
  }

  /// Writes a tightly-packed RGBA rectangle cropped from a full BGRA image buffer.
  #[napi]
  pub fn write_rect(
    &mut self,
    buffer: Buffer,
    image_width: u32,
    rect: DirtyRect,
  ) -> napi::Result<()> {
    let src_slice = buffer.as_ref();
    let bgra_rect = bgra_to_rgba::Rect {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
    #[cfg(target_os = "linux")]
    {
      let _ = image_width;
      self.last_solid = None;
      let target = self.size as usize;
      let res = SCRATCH.with(|cell| {
        let mut buf = cell.borrow_mut();
        if buf.len() != target {
          buf.resize(target, 0);
        }
        if !bgra_to_rgba::bgra_to_rgba_rect(src_slice, &mut buf, image_width, bgra_rect) {
          return Err(napi::Error::from_reason("Failed to convert BGRA rect to RGBA"));
        }
        self.publish_bytes(&buf)
      });
      return res;
    }
    #[cfg(not(target_os = "linux"))]
    {
      let dst_ptr = self.ensure_mapped(false)?;
      let dst_slice = unsafe { std::slice::from_raw_parts_mut(dst_ptr, self.size as usize) };
      if !bgra_to_rgba::bgra_to_rgba_rect(src_slice, dst_slice, image_width, bgra_rect) {
        return Err(napi::Error::from_reason("Failed to convert BGRA rect to RGBA"));
      }
      Ok(())
    }
  }

  /// Writes a full BGRA image buffer using a shared thread-local staging buffer on Linux
  /// (avoids per-wrapper allocations when callers retain wrappers until terminal ACK).
  #[napi]
  pub fn write_full(&mut self, buffer: Buffer, image_width: u32) -> napi::Result<()> {
    let src_slice = buffer.as_ref();
    #[cfg(target_os = "linux")]
    {
      let _ = image_width;
      self.last_solid = None;
      let target = self.size as usize;
      return SCRATCH.with(|cell| {
        let mut buf = cell.borrow_mut();
        if buf.len() != target {
          buf.resize(target, 0);
        }
        if !bgra_to_rgba::bgra_to_rgba(src_slice, &mut buf) {
          return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
        }
        self.publish_bytes(&buf)
      });
    }
    #[cfg(not(target_os = "linux"))]
    {
      let _ = image_width;
      let dst_ptr = self.ensure_mapped(false)?;
      let dst_slice = unsafe { std::slice::from_raw_parts_mut(dst_ptr, self.size as usize) };
      if !bgra_to_rgba::bgra_to_rgba(src_slice, dst_slice) {
        return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
      }
      Ok(())
    }
  }

  /// Writes an image buffer to the shared memory at the specified dirty rectangle
  #[napi]
  pub fn write(
    &mut self,
    buffer: Buffer,
    image_width: u32,
    dirty_rect: Option<DirtyRect>,
  ) -> napi::Result<()> {
    let src_slice = buffer.as_ref();
    #[cfg(target_os = "linux")]
    {
      let _ = image_width;
      self.last_solid = None;
      let dst_slice = self.ensure_scratch(dirty_rect.is_some());
      match dirty_rect {
        Some(rect) => {
          let bgra_rect = bgra_to_rgba::Rect {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
          if !bgra_to_rgba::bgra_to_rgba_inplace(src_slice, dst_slice, image_width, bgra_rect) {
            return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
          }
        }
        None => {
          if !bgra_to_rgba::bgra_to_rgba(src_slice, dst_slice) {
            return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
          }
        }
      }
      return self.publish_scratch();
    }
    #[cfg(not(target_os = "linux"))]
    {
      let dst_ptr = self.ensure_mapped(dirty_rect.is_some())?;
      let dst_slice = unsafe { std::slice::from_raw_parts_mut(dst_ptr, self.size as usize) };

      match dirty_rect {
        Some(rect) => {
          let bgra_rect = bgra_to_rgba::Rect {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
          if !bgra_to_rgba::bgra_to_rgba_inplace(src_slice, dst_slice, image_width, bgra_rect) {
            return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
          }
        }
        None => {
          if !bgra_to_rgba::bgra_to_rgba(src_slice, dst_slice) {
            return Err(napi::Error::from_reason("Failed to convert BGRA to RGBA"));
          }
        }
      }

      Ok(())
    }
  }
}
