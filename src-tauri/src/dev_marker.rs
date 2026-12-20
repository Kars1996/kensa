//! The DEV marker of a debug build, drawn on the app icon the way the attention dot is.
//!
//! The marker is an amber rounded box with the letters DEV. Debug builds show it on the Windows
//! taskbar overlay and on the tray icon. Release builds never call this module.
//!
//! How attention and the marker share the icon (see `commands::attention`):
//! - Taskbar overlay: there is one slot. The red attention dot takes it while something needs
//!   attention. The DEV marker is in the slot at all other times.
//! - Tray icon: always carries the marker, and also the red dot while something needs attention.

/// True in a debug build. A release build has no marker.
pub const DEV_BUILD: bool = cfg!(debug_assertions);

/// Amber. It is not the red of the attention dot.
pub const MARKER_COLOR: [u8; 4] = [245, 158, 11, 255];
/// The attention dot.
pub const DOT_COLOR: [u8; 4] = [239, 68, 68, 255];
const LETTER_COLOR: [u8; 4] = [24, 16, 0, 255];

/// Side of the square taskbar overlay image. Windows scales it down to 16 pixels.
#[cfg_attr(not(windows), allow(dead_code))]
pub const OVERLAY_SIZE: u32 = 32;

const GLYPH_COLS: usize = 3;
const GLYPH_ROWS: usize = 5;
/// The letters D, E and V as 3 by 5 bitmaps, one row per entry, the left column is the high bit.
const GLYPHS: [[u8; GLYPH_ROWS]; 3] = [
    [0b110, 0b101, 0b101, 0b101, 0b110],
    [0b111, 0b100, 0b110, 0b100, 0b111],
    [0b101, 0b101, 0b101, 0b101, 0b010],
];
/// Columns of the whole word: three letters and a gap of one column between them.
const WORD_COLS: usize = GLYPHS.len() * GLYPH_COLS + (GLYPHS.len() - 1);

/// An RGBA image: 4 bytes per pixel, rows from the top.
pub struct Rgba {
    pub width: u32,
    pub height: u32,
    pub data: Vec<u8>,
}

impl Rgba {
    #[cfg_attr(not(windows), allow(dead_code))]
    fn blank(width: u32, height: u32) -> Self {
        Self { width, height, data: vec![0; (width * height * 4) as usize] }
    }

    fn put(&mut self, x: u32, y: u32, color: [u8; 4]) {
        let at = ((y * self.width + x) * 4) as usize;
        self.data[at..at + 4].copy_from_slice(&color);
    }
}

/// Whether the point is inside a rounded rectangle of the given size, corners at radius `radius`.
fn in_rounded_rect(x: f32, y: f32, width: f32, height: f32, radius: f32) -> bool {
    let dx = (radius - x).max(x - (width - radius)).max(0.0);
    let dy = (radius - y).max(y - (height - radius)).max(0.0);
    dx * dx + dy * dy <= radius * radius
}

/// Whether the word DEV has ink at this cell of its grid.
fn word_ink(col: usize, row: usize) -> bool {
    let slot = GLYPH_COLS + 1;
    let letter = col / slot;
    let inside = col % slot;
    letter < GLYPHS.len()
        && inside < GLYPH_COLS
        && (GLYPHS[letter][row] >> (GLYPH_COLS - 1 - inside)) & 1 == 1
}

/// Draw the marker into the box at `(left, top)` of size `width` by `height`.
fn draw_marker(image: &mut Rgba, left: u32, top: u32, width: u32, height: u32) {
    let (w, h) = (width as f32, height as f32);
    let margin_x = w * 0.12;
    let margin_y = h * 0.26;
    let text_w = w - 2.0 * margin_x;
    let text_h = h - 2.0 * margin_y;
    for y in 0..height {
        for x in 0..width {
            let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
            if !in_rounded_rect(fx, fy, w, h, h * 0.25) {
                continue;
            }
            let col = ((fx - margin_x) / text_w * WORD_COLS as f32).floor();
            let row = ((fy - margin_y) / text_h * GLYPH_ROWS as f32).floor();
            let ink = col >= 0.0
                && row >= 0.0
                && (col as usize) < WORD_COLS
                && (row as usize) < GLYPH_ROWS
                && word_ink(col as usize, row as usize);
            image.put(left + x, top + y, if ink { LETTER_COLOR } else { MARKER_COLOR });
        }
    }
}

/// The taskbar overlay: the marker alone, filling a square image.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn overlay() -> Rgba {
    let mut image = Rgba::blank(OVERLAY_SIZE, OVERLAY_SIZE);
    draw_marker(&mut image, 0, 0, OVERLAY_SIZE, OVERLAY_SIZE);
    image
}

/// The tray icon: the app icon with the marker along its bottom edge. With `attention` it also
/// has the red dot in the top right corner.
pub fn tray_icon(base: &[u8], width: u32, height: u32, attention: bool) -> Rgba {
    let mut image = Rgba { width, height, data: base.to_vec() };
    let pill_w = (width as f32 * 0.9).round() as u32;
    let pill_h = (height as f32 * 0.5).round() as u32;
    draw_marker(&mut image, width - pill_w, height - pill_h, pill_w, pill_h);
    if attention {
        let radius = width.min(height) as f32 * 0.22;
        let (cx, cy) = (width as f32 - radius, radius);
        for y in 0..height {
            for x in 0..width {
                let (dx, dy) = (x as f32 + 0.5 - cx, y as f32 + 0.5 - cy);
                if dx * dx + dy * dy <= radius * radius {
                    image.put(x, y, DOT_COLOR);
                }
            }
        }
    }
    image
}

#[cfg(test)]
mod tests {
    use super::*;

    fn contains(image: &Rgba, color: [u8; 4]) -> bool {
        image.data.chunks_exact(4).any(|pixel| pixel == color)
    }

    #[test]
    fn overlay_has_the_expected_size_and_marker_colour() {
        let image = overlay();
        assert_eq!((image.width, image.height), (OVERLAY_SIZE, OVERLAY_SIZE));
        assert_eq!(image.data.len(), (OVERLAY_SIZE * OVERLAY_SIZE * 4) as usize);
        assert!(contains(&image, MARKER_COLOR));
        assert!(contains(&image, LETTER_COLOR));
        assert!(!contains(&image, DOT_COLOR));
    }

    #[test]
    fn tray_icon_keeps_its_size_and_adds_the_dot_only_for_attention() {
        let base = vec![10u8; 32 * 32 * 4];
        let quiet = tray_icon(&base, 32, 32, false);
        assert_eq!((quiet.width, quiet.height, quiet.data.len()), (32, 32, 32 * 32 * 4));
        assert!(contains(&quiet, MARKER_COLOR));
        assert!(!contains(&quiet, DOT_COLOR));
        let loud = tray_icon(&base, 32, 32, true);
        assert!(contains(&loud, MARKER_COLOR));
        assert!(contains(&loud, DOT_COLOR));
    }
}
