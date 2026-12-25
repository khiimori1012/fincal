#!/usr/bin/env bash
set -euo pipefail

# One-command importer for Google Flow (Nano Banana 3 image + Veo 4s loop video) assets
# Usage:
#   ./scripts/import-flow-holiday-asset.sh <holiday_key> --hero ~/Downloads/hero.png [--crest ~/Downloads/crest.png] [--video ~/Downloads/veo.mp4]
#
# Supported keys:
#   new_year, spring_festival, lantern_festival, valentines, qingming, labor_day,
#   dragon_boat, qixi, mid_autumn, national_day, halloween, thanksgiving, christmas

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <holiday_key> [--hero <img_path>] [--crest <png_path>] [--video <mp4_path>]" >&2
  exit 1
fi

KEY="$1"
shift

HERO_IN=""
CREST_IN=""
VIDEO_IN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --hero) HERO_IN="$2"; shift 2 ;;
    --crest) CREST_IN="$2"; shift 2 ;;
    --video) VIDEO_IN="$2"; shift 2 ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/../apps/web/public/holidays/${KEY}"
mkdir -p "${OUT_DIR}"

if [[ -n "${HERO_IN}" ]]; then
  echo "-> Optimizing Nano Banana 3 hero image to 1920x1080 WebP (q=86)..."
  python3 - "$HERO_IN" "${OUT_DIR}/hero.webp" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
im.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
im.save(sys.argv[2], "WEBP", quality=86, method=6)
PY
fi

if [[ -n "${CREST_IN}" ]]; then
  echo "-> Trimming alpha & optimizing 3D transparent crest to 260x260 WebP..."
  python3 - "$CREST_IN" "${OUT_DIR}/crest.webp" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGBA")
alpha = im.getchannel("A")
mask = alpha.point(lambda p: 255 if p > 16 else 0)
bbox = mask.getbbox()
if bbox:
    crop = im.crop(bbox)
    w, h = crop.size
    side = max(w, h) + 16
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(crop, ((side - w) // 2, (side - h) // 2))
    im = sq
im = im.resize((260, 260), Image.Resampling.LANCZOS)
im.save(sys.argv[2], "WEBP", quality=86, method=6)
PY
fi

if [[ -n "${VIDEO_IN}" ]]; then
  if command -v ffmpeg >/dev/null 2>&1; then
    echo "-> Compressing Flow Veo loop video via ffmpeg (native 1280x720 HD H.264 faststart, muted)..."
    ffmpeg -y -i "${VIDEO_IN}" \
      -an \
      -vf "scale='min(1280,iw)':-2:flags=lanczos" \
      -c:v libx264 -profile:v high -level 4.1 -pix_fmt yuv420p \
      -crf 21 -preset slow -movflags +faststart \
      "${OUT_DIR}/hero.mp4"
  elif command -v swift >/dev/null 2>&1; then
    echo "-> Compressing Flow Veo loop video via macOS Apple Silicon AVFoundation (native 1280x720 @ 3Mbps HD faststart, muted)..."
    swift - "${VIDEO_IN}" "${OUT_DIR}/hero.mp4" <<'SWIFT'
import Foundation
import AVFoundation

let inURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outURL = URL(fileURLWithPath: CommandLine.arguments[2])
try? FileManager.default.removeItem(at: outURL)

let asset = AVURLAsset(url: inURL)
let sem = DispatchSemaphore(value: 0)
var videoTrack: AVAssetTrack?
Task {
    videoTrack = (try? await asset.loadTracks(withMediaType: .video))?.first
    sem.signal()
}
sem.wait()
guard let vTrack = videoTrack else { exit(1) }

let reader = try AVAssetReader(asset: asset)
let readerOut = AVAssetReaderTrackOutput(track: vTrack, outputSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
])
reader.add(readerOut)

let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let writerIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: 1280,
    AVVideoHeightKey: 720,
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 3_000_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: 48,
    ]
])
writerIn.expectsMediaDataInRealTime = false
writer.add(writerIn)
guard reader.startReading() else { exit(1) }
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let doneSem = DispatchSemaphore(value: 0)
writerIn.requestMediaDataWhenReady(on: DispatchQueue(label: "veo.encode")) {
    while writerIn.isReadyForMoreMediaData {
        if let sample = readerOut.copyNextSampleBuffer() {
            writerIn.append(sample)
        } else {
            writerIn.markAsFinished()
            writer.finishWriting { doneSem.signal() }
            break
        }
    }
}
doneSem.wait()
if writer.status != .completed { exit(1) }
SWIFT
    rm -f "${OUT_DIR}"/*.sb-*
  else
    echo "Neither ffmpeg nor swift found; copying original MP4 directly." >&2
    cp "${VIDEO_IN}" "${OUT_DIR}/hero.mp4"
  fi
fi

echo "Done! Installed assets in ${OUT_DIR}:"
ls -lh "${OUT_DIR}"
