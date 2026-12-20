#!/bin/sh
# Builds the WebAssembly mesher (wasm/src/lib.rs) into public/js/mesh-wasm.js, as a module holding the bytes, so it arrives with the
# other modules (index.html preloads it) instead of as one more fetch. Needs Rust with the wasm32 target:
#   rustup target add wasm32-unknown-unknown
# The built file is committed, so the site itself still has no build step; rerun this after changing wasm/src/lib.rs.
set -e
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown
W=target/wasm32-unknown-unknown/release/mesh.wasm
{ echo "// built by wasm/build.sh from wasm/src/lib.rs: the WebAssembly voxel mesher, $(wc -c < $W) bytes. Don't edit"; printf "export default '"; base64 -w0 $W; echo "';"; } > ../public/js/mesh-wasm.js
ls -l $W ../public/js/mesh-wasm.js
