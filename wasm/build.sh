#!/bin/sh
# Builds the WebAssembly mesher (wasm/src/lib.rs) into src/mesh-wasm.js, as a module holding the bytes, so it is bundled with the
# other scripts by build.mjs instead of being one more fetch. Needs Rust with the wasm32 target:
#   rustup target add wasm32-unknown-unknown
# The built file is committed, so deploying needs no Rust; rerun this after changing wasm/src/lib.rs, then node build.mjs.
set -e
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown
W=target/wasm32-unknown-unknown/release/mesh.wasm
{ echo "// built by wasm/build.sh from wasm/src/lib.rs: the WebAssembly voxel mesher, $(wc -c < $W) bytes. Don't edit"; printf "export default '"; base64 -w0 $W; echo "';"; } > ../src/mesh-wasm.js
ls -l $W ../src/mesh-wasm.js
