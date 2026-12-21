//! One quad per open voxel face, four corners each, with corner shade (ambient occlusion) and the glow of nearby lights baked in.
//! The same as mesh() in public/js/vox.js, which is used when WebAssembly isn't available. No allocator tricks: the page passes
//! the grid in, calls mesh(), and reads the vertices and indices back out of this module's memory.
#![no_std]
extern crate alloc;
use alloc::vec::Vec;

#[global_allocator]
static ALLOC: Bump = Bump;
// a bump allocator: everything is thrown away together by reset() before each mesh
struct Bump;
static mut TOP: usize = 0;
unsafe impl core::alloc::GlobalAlloc for Bump {
    unsafe fn alloc(&self, l: core::alloc::Layout) -> *mut u8 {
        extern "C" { static __heap_base: u8; }
        let base = core::ptr::addr_of!(__heap_base) as usize;
        if TOP < base { TOP = base; }
        let at = (TOP + l.align() - 1) & !(l.align() - 1); let end = at + l.size();
        let have = core::arch::wasm32::memory_size(0) * 65536;
        if end > have && core::arch::wasm32::memory_grow(0, (end - have + 65535) / 65536) == usize::MAX { return core::ptr::null_mut(); }
        TOP = end; at as *mut u8
    }
    unsafe fn dealloc(&self, _: *mut u8, _: core::alloc::Layout) {}
}
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

static mut OUT_V: usize = 0;
static mut OUT_I: usize = 0;

#[no_mangle]
pub unsafe extern "C" fn reset() { TOP = 0; }
#[no_mangle]
pub unsafe extern "C" fn alloc(n: usize) -> *mut u8 { alloc::alloc::alloc(core::alloc::Layout::from_size_align_unchecked(n.max(1), 8)) }
#[no_mangle]
pub unsafe extern "C" fn out_vertices() -> usize { OUT_V }
#[no_mangle]
pub unsafe extern "C" fn out_indices() -> usize { OUT_I }

const DIRS: [[i32; 3]; 6] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const UV: [[[i32; 3]; 2]; 6] = [[[0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]]];
const AO: [f32; 4] = [0.55, 0.7, 0.86, 1.0];
const RAD: i32 = 6;
const STRIDE: usize = 24;

// sqrt without std (only used for the glow kernel's ~900 offsets): Newton's method, to full f32 precision
fn sqrtf(x: f32) -> f32 { if x <= 0.0 { return 0.0; } let x = x as f64; let mut r = if x > 1.0 { x / 2.0 } else { 1.0 }; for _ in 0..30 { r = 0.5 * (r + x / r); } r as f32 }

/// c: colours (0 = empty), e: emission, id: landmark, an: animation, ph: phase, all nx*ny*nz, indexed (x*nz + z)*ny + y.
/// Returns the number of quads; their vertices (STRIDE bytes each, four per quad) and indices (six u32 per quad) are at out_vertices() and out_indices()
#[no_mangle]
pub unsafe extern "C" fn mesh(nx: i32, ny: i32, nz: i32, c: *const u32, e: *const u8, id: *const u8, an: *const u8, ph: *const u8, glow: i32, floor: i32, cx: f32, cy: f32, cz: f32) -> u32 {
    let n = (nx * ny * nz) as usize;
    let c = core::slice::from_raw_parts(c, n); let e = core::slice::from_raw_parts(e, n); let id = core::slice::from_raw_parts(id, n);
    let an = core::slice::from_raw_parts(an, n); let ph = core::slice::from_raw_parts(ph, n);
    let idx = |x: i32, y: i32, z: i32| ((x * nz + z) * ny + y) as usize;
    // a copy of the grid with a one-cell empty border, so no neighbour lookup needs a bounds check
    let py = (ny + 2) as isize; let sx = (nz + 2) as isize * py;
    let mut p: Vec<u8> = alloc::vec![0u8; ((nx + 2) as isize * sx) as usize];
    for x in 0..nx { for z in 0..nz { let i = idx(x, 0, z); let o = (x as isize + 1) * sx + (z as isize + 1) * py + 1; for y in 0..ny { if c[i + y as usize] != 0 { p[(o + y as isize) as usize] = 1; } } } }
    let step: [isize; 6] = core::array::from_fn(|d| DIRS[d][0] as isize * sx + DIRS[d][2] as isize * py + DIRS[d][1] as isize);
    let su: [isize; 6] = core::array::from_fn(|d| { let u = UV[d][0]; u[0] as isize * sx + u[2] as isize * py + u[1] as isize });
    let sv: [isize; 6] = core::array::from_fn(|d| { let v = UV[d][1]; v[0] as isize * sx + v[2] as isize * py + v[1] as isize });
    // glow: every light spreads its colour over the cells within RAD of it
    let mut g: Vec<f32> = Vec::new();
    if glow != 0 {
        g = alloc::vec![0f32; n * 3];
        let mut ker: Vec<(i32, i32, i32, f32)> = Vec::new();
        for kx in -RAD..=RAD { for kz in -RAD..=RAD { for ky in -RAD..=RAD { let d = sqrtf((kx * kx + ky * ky + kz * kz) as f32); if d < RAD as f32 { let t = 1.0 - d / RAD as f32; ker.push((kx, ky, kz, t * t / (1.0 + d * 0.6))); } } } }
        for x in 0..nx { for z in 0..nz { for y in 0..ny {
            let i = idx(x, y, z); if e[i] < 90 || (an[i] > 2 && an[i] != 8) { continue; }
            let col = c[i]; let k = e[i] as f32 / 255.0;
            let r = ((col >> 16) & 255) as f32 / 255.0 * k; let gg = ((col >> 8) & 255) as f32 / 255.0 * k; let b = (col & 255) as f32 / 255.0 * k;
            for &(kx, ky, kz, f) in ker.iter() {
                let (xx, yy, zz) = (x + kx, y + ky, z + kz); if xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= nz { continue; }
                let j = idx(xx, yy, zz) * 3; g[j] += r * f; g[j + 1] += gg * f; g[j + 2] += b * f;
            }
        } } }
    }
    // count the open faces, then write them
    let mut q = 0usize;
    for x in 0..nx { for z in 0..nz { for y in 0..ny {
        let o = (x as isize + 1) * sx + (z as isize + 1) * py + y as isize + 1; if p[o as usize] == 0 { continue; }
        for d in 0..6 { if p[(o + step[d]) as usize] == 0 && !(floor != 0 && d == 3 && y == 0) { q += 1; } }
    } } }
    let mut v: Vec<u8> = alloc::vec![0u8; q * 4 * STRIDE]; let mut ix: Vec<u32> = alloc::vec![0u32; q * 6];
    let mut k6 = 0usize; let mut qi = 0usize;
    for x in 0..nx { for z in 0..nz { for y in 0..ny {
        let o = (x as isize + 1) * sx + (z as isize + 1) * py + y as isize + 1; if p[o as usize] == 0 { continue; }
        let i = idx(x, y, z); let col = c[i];
        for d in 0..6 {
            let a0 = o + step[d]; if p[a0 as usize] != 0 || (floor != 0 && d == 3 && y == 0) { continue; }
            let [dx, dy, dz] = DIRS[d]; let [uu, vv] = UV[d]; let (ax, ay, az) = (x + dx, y + dy, z + dz);
            let (mut gr, mut gg, mut gb) = (0u8, 0u8, 0u8);
            if glow != 0 && ax >= 0 && ay >= 0 && az >= 0 && ax < nx && ay < ny && az < nz { let j = idx(ax, ay, az) * 3; gr = (g[j] * 120.0).min(255.0) as u8; gg = (g[j + 1] * 120.0).min(255.0) as u8; gb = (g[j + 2] * 120.0).min(255.0) as u8; }
            let mut ao = [0usize; 4]; let mut sum = 0f32;
            for k in 0..4 {
                let a = (k & 1) as i32; let b = (k >> 1) as i32; let pu = if a == 1 { su[d] } else { -su[d] }; let pv = if b == 1 { sv[d] } else { -sv[d] };
                let s1 = p[(a0 + pu) as usize] as usize; let s2 = p[(a0 + pv) as usize] as usize; let s3 = p[(a0 + pu + pv) as usize] as usize;
                let w = if s1 == 1 && s2 == 1 { 0 } else { 3 - s1 - s2 - s3 }; ao[k] = w; sum += AO[w];
                let base = (qi * 4 + k) * STRIDE;
                let pos = [
                    (x + if dx > 0 { 1 } else { 0 } + a * uu[0] + b * vv[0]) as f32 - cx,
                    (y + if dy > 0 { 1 } else { 0 } + a * uu[1] + b * vv[1]) as f32 - cy,
                    (z + if dz > 0 { 1 } else { 0 } + a * uu[2] + b * vv[2]) as f32 - cz,
                ];
                for t in 0..3 { v[base + t * 4..base + t * 4 + 4].copy_from_slice(&pos[t].to_le_bytes()); }
                v[base + 12] = d as u8; v[base + 13] = id[i]; v[base + 14] = an[i]; v[base + 15] = ph[i];
                v[base + 16] = (col >> 16) as u8; v[base + 17] = (col >> 8) as u8; v[base + 18] = col as u8;
                v[base + 20] = gr; v[base + 21] = gg; v[base + 22] = gb; v[base + 23] = e[i];
            }
            let fl = (sum / 4.0 * 255.0 + 0.5) as u8; for k in 0..4 { v[(qi * 4 + k) * STRIDE + 19] = fl; }
            let b = (qi * 4) as u32;
            let t: [u32; 6] = if ao[0] + ao[3] < ao[1] + ao[2] { [b, b + 1, b + 2, b + 1, b + 3, b + 2] } else { [b, b + 1, b + 3, b, b + 3, b + 2] };
            ix[k6..k6 + 6].copy_from_slice(&t); k6 += 6; qi += 1;
        }
    } } }
    OUT_V = v.as_ptr() as usize; OUT_I = ix.as_ptr() as usize; core::mem::forget(v); core::mem::forget(ix);
    q as u32
}
