#!/bin/bash

# Create ICNS files from the source PNG
# This script uses macOS built-in tools to create proper icon sets

PROJECT_ROOT="$(dirname "$0")/.."
SOURCE_PNG="$PROJECT_ROOT/assets/personalFlow.png"
ASSETS_DIR="$PROJECT_ROOT/assets"

# Check if source exists
if [ ! -f "$SOURCE_PNG" ]; then
    echo "❌ Source PNG not found: $SOURCE_PNG"
    exit 1
fi

echo "🚀 Creating ICNS files from PNG source..."

# Function to create ICNS
create_icns() {
    local suffix="$1"
    local iconset_dir="$ASSETS_DIR/AppIcon${suffix}.iconset"
    local icns_file="$ASSETS_DIR/icon${suffix}.icns"
    
    # Create iconset directory
    rm -rf "$iconset_dir"
    mkdir -p "$iconset_dir"
    
    # Create required icon sizes
    sips -z 16 16     "$SOURCE_PNG" --out "$iconset_dir/icon_16x16.png"
    sips -z 32 32     "$SOURCE_PNG" --out "$iconset_dir/icon_16x16@2x.png"
    sips -z 32 32     "$SOURCE_PNG" --out "$iconset_dir/icon_32x32.png"
    sips -z 64 64     "$SOURCE_PNG" --out "$iconset_dir/icon_32x32@2x.png"
    sips -z 128 128   "$SOURCE_PNG" --out "$iconset_dir/icon_128x128.png"
    sips -z 256 256   "$SOURCE_PNG" --out "$iconset_dir/icon_128x128@2x.png"
    sips -z 256 256   "$SOURCE_PNG" --out "$iconset_dir/icon_256x256.png"
    sips -z 512 512   "$SOURCE_PNG" --out "$iconset_dir/icon_256x256@2x.png"
    sips -z 512 512   "$SOURCE_PNG" --out "$iconset_dir/icon_512x512.png"
    sips -z 1024 1024 "$SOURCE_PNG" --out "$iconset_dir/icon_512x512@2x.png"
    
    # Create ICNS file
    iconutil -c icns -o "$icns_file" "$iconset_dir"
    
    # Clean up
    rm -rf "$iconset_dir"
    
    echo "✅ Created icon${suffix}.icns"
}

# Create production ICNS
create_icns ""

# Create development ICNS (for now, same as production - DEV overlay would require ImageMagick)
create_icns "-dev"

echo "✅ ICNS files created successfully"