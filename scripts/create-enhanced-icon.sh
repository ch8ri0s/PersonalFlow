#!/bin/bash

# Enhanced icon creator with Apple DMG style improvements
# This script creates production-quality icons with subtle enhancements

PROJECT_ROOT="$(dirname "$0")/.."
SOURCE_PNG="$PROJECT_ROOT/assets/personalFlow.png"
ASSETS_DIR="$PROJECT_ROOT/assets"
TEMP_DIR="$ASSETS_DIR/temp_icon_processing"

# Check if source exists
if [ ! -f "$SOURCE_PNG" ]; then
    echo "❌ Source PNG not found: $SOURCE_PNG"
    exit 1
fi

echo "🚀 Creating enhanced Apple-style icons from PNG source..."

# Create temp directory
mkdir -p "$TEMP_DIR"

# Function to create enhanced ICNS with Apple DMG styling
create_enhanced_icns() {
    local suffix="$1"
    local is_dev="$2"
    local iconset_dir="$ASSETS_DIR/AppIcon${suffix}.iconset"
    local icns_file="$ASSETS_DIR/icon${suffix}.icns"
    
    # Create iconset directory
    rm -rf "$iconset_dir"
    mkdir -p "$iconset_dir"
    
    echo "📱 Creating enhanced icon sizes${suffix}..."
    
    # Icon sizes for macOS (following Apple's guidelines)
    declare -a sizes=("16" "32" "32" "64" "128" "256" "256" "512" "512" "1024")
    declare -a names=("icon_16x16.png" "icon_16x16@2x.png" "icon_32x32.png" "icon_32x32@2x.png" 
                     "icon_128x128.png" "icon_128x128@2x.png" "icon_256x256.png" "icon_256x256@2x.png"
                     "icon_512x512.png" "icon_512x512@2x.png")
    
    # Process each size
    for i in "${!sizes[@]}"; do
        local size="${sizes[i]}"
        local filename="${names[i]}"
        local output_path="$iconset_dir/$filename"
        local temp_path="$TEMP_DIR/temp_${size}.png"
        
        # Create base icon with subtle enhancements
        if command -v magick >/dev/null 2>&1; then
            # Use ImageMagick if available for better quality
            magick "$SOURCE_PNG" \
                -resize "${size}x${size}" \
                -unsharp 0x1+0.5+0 \
                -quality 100 \
                "$temp_path"
            
            # Add subtle shadow for larger sizes (Apple DMG style)
            if [ "$size" -ge 128 ]; then
                magick "$temp_path" \
                    \( +clone -background black -shadow 10x3+2+2 \) \
                    +swap -background transparent -layers merge +repage \
                    "$temp_path"
            fi
            
            # Add DEV overlay for development version
            if [ "$is_dev" = "true" ] && [ "$size" -ge 64 ]; then
                local font_size=$((size / 8))
                [ "$font_size" -lt 8 ] && font_size=8
                
                magick "$temp_path" \
                    -gravity SouthEast \
                    -fill "rgba(255,69,0,0.9)" \
                    -draw "roundRectangle $((size*3/4)),$((size*3/4)) $((size-4)),$((size-4)) 4,4" \
                    -fill white -font Helvetica-Bold -pointsize "$font_size" \
                    -annotate +$((size/20))+$((size/20)) "DEV" \
                    "$temp_path"
            fi
            
            cp "$temp_path" "$output_path"
        else
            # Fallback to sips (built into macOS)
            sips -z "$size" "$size" "$SOURCE_PNG" --out "$temp_path" >/dev/null 2>&1
            
            # Add DEV overlay using sips if in dev mode (limited but functional)
            if [ "$is_dev" = "true" ] && [ "$size" -ge 128 ]; then
                # Create a simple red overlay (sips is limited)
                cp "$temp_path" "$output_path"
                echo "  ⚠️  DEV overlay skipped (ImageMagick not available)"
            else
                cp "$temp_path" "$output_path"
            fi
        fi
        
        echo "  ✅ Created $filename (${size}x${size})"
    done
    
    # Create ICNS file using iconutil
    echo "🎨 Creating ICNS file..."
    iconutil -c icns -o "$icns_file" "$iconset_dir"
    
    if [ $? -eq 0 ]; then
        echo "  ✅ Created icon${suffix}.icns"
    else
        echo "  ❌ Failed to create icon${suffix}.icns"
        return 1
    fi
    
    # Clean up iconset directory
    rm -rf "$iconset_dir"
}

# Check for ImageMagick
if command -v magick >/dev/null 2>&1; then
    echo "📸 Using ImageMagick for enhanced icon processing"
else
    echo "⚠️  ImageMagick not found - using basic sips processing"
    echo "   Install with: brew install imagemagick"
fi

# Create production ICNS with enhancements
create_enhanced_icns "" "false"

# Create development ICNS with DEV overlay
create_enhanced_icns "-dev" "true"

# Clean up temp directory
rm -rf "$TEMP_DIR"

echo ""
echo "✨ Enhanced Apple-style icons created successfully!"
echo "📁 Icons created:"
echo "   • assets/icon.icns (Production)"
echo "   • assets/icon-dev.icns (Development with DEV overlay)"
echo ""

if ! command -v magick >/dev/null 2>&1; then
    echo "💡 Tip: Install ImageMagick for enhanced visual effects:"
    echo "   brew install imagemagick"
fi