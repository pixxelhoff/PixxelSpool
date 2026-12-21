// The views of a pixel clock on 32x8 pixels, both fonts, the small animations: the pictures in the window of the clock
// (clock_preview.cpp, clock_sprite.py). Once the firmware of the pixel clock, now the clock runs AWTRIX NG (clock_ng.py).
//
//   Face face;  face.show(view, now);  face.render(now);  face.px[y][x] = {r, g, b}
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace clockface {

constexpr int W = 32, H = 8;
constexpr int SCROLL_MS = 90;      // per pixel of running text: slowly, easier to read

struct Rgb {
  uint8_t r = 0, g = 0, b = 0;
  Rgb() = default;
  constexpr Rgb(uint8_t r, uint8_t g, uint8_t b) : r(r), g(g), b(b) {}
  Rgb dim(float f) const { f = std::clamp(f, 0.0f, 1.0f); return Rgb(r * f, g * f, b * f); }
  int light() const { return (r * 3 + g * 6 + b) / 10; }
  bool operator==(const Rgb &o) const { return r == o.r && g == o.g && b == o.b; }
};
inline Rgb mix(Rgb a, Rgb b, float t) { return Rgb(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t); }

constexpr Rgb WHITE{235, 235, 225}, QUIET{95, 95, 90}, TRACK{26, 26, 26}, PINK{255, 20, 110}, BLUE{40, 130, 255}, AMBER{255, 140, 0}, RED{255, 25, 15}, GREEN{30, 210, 70};

// ---------------------------------------------------------------- fonts: one string per glyph, rows separated by '|'

struct Glyph { const char *c, *rows; };

constexpr Glyph BIG[] = {      // 7 high, digits all 4 wide so that a running weight does not jump
    {"0", ".##.|#..#|#..#|#..#|#..#|#..#|.##."}, {"1", "..#.|.##.|..#.|..#.|..#.|..#.|.###"},
    {"2", ".##.|#..#|...#|..#.|.#..|#...|####"}, {"3", ".##.|#..#|...#|.##.|...#|#..#|.##."},
    {"4", "#..#|#..#|#..#|####|...#|...#|...#"}, {"5", "####|#...|###.|...#|...#|#..#|.##."},
    {"6", ".##.|#...|#...|###.|#..#|#..#|.##."}, {"7", "####|...#|...#|..#.|..#.|.#..|.#.."},
    {"8", ".##.|#..#|#..#|.##.|#..#|#..#|.##."}, {"9", ".##.|#..#|#..#|.###|...#|...#|.##."},
    {"A", ".##.|#..#|#..#|####|#..#|#..#|#..#"}, {"B", "###.|#..#|#..#|###.|#..#|#..#|###."},
    {"C", ".##.|#..#|#...|#...|#...|#..#|.##."}, {"D", "###.|#..#|#..#|#..#|#..#|#..#|###."},
    {"E", "####|#...|#...|###.|#...|#...|####"}, {"F", "####|#...|#...|###.|#...|#...|#..."},
    {"G", ".##.|#..#|#...|#.##|#..#|#..#|.###"}, {"H", "#..#|#..#|#..#|####|#..#|#..#|#..#"},
    {"I", "###|.#.|.#.|.#.|.#.|.#.|###"},        {"J", "..##|...#|...#|...#|...#|#..#|.##."},
    {"K", "#..#|#..#|#.#.|##..|#.#.|#..#|#..#"}, {"L", "#...|#...|#...|#...|#...|#...|####"},
    {"M", "#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#"}, {"N", "#..#|##.#|##.#|#.##|#.##|#..#|#..#"},
    {"O", ".##.|#..#|#..#|#..#|#..#|#..#|.##."}, {"P", "###.|#..#|#..#|###.|#...|#...|#..."},
    {"Q", ".##.|#..#|#..#|#..#|#..#|#.#.|.#.#"}, {"R", "###.|#..#|#..#|###.|#.#.|#..#|#..#"},
    {"S", ".###|#...|#...|.##.|...#|...#|###."}, {"T", "###|.#.|.#.|.#.|.#.|.#.|.#."},
    {"U", "#..#|#..#|#..#|#..#|#..#|#..#|.##."}, {"V", "#...#|#...#|#...#|#...#|.#.#.|.#.#.|..#.."},
    {"W", "#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#"}, {"X", "#..#|#..#|.##.|.##.|.##.|#..#|#..#"},
    {"Y", "#...#|#...#|.#.#.|..#..|..#..|..#..|..#.."}, {"Z", "####|...#|..#.|..#.|.#..|#...|####"},
    {"Ä", "#..#|....|.##.|#..#|####|#..#|#..#"}, {"Ö", "#..#|....|.##.|#..#|#..#|#..#|.##."},
    {"Ü", "#..#|....|#..#|#..#|#..#|#..#|.##."}, {"-", "..|..|..|##|..|..|.."},
    {":", ".|.|#|.|#|.|."},                      {".", ".|.|.|.|.|.|#"},
    {"%", "##...|##..#|...#.|..#..|.#...|#..##|...##"}, {"?", ".##.|#..#|...#|..#.|.#..|....|.#.."},
    {"!", "#|#|#|#|#|.|#"},                      {" ", "..|..|..|..|..|..|.."},
    {",", "..|..|..|..|..|.#|#."},             {"°", "##|##|..|..|..|..|.."},
    {"+", "...|...|.#.|###|.#.|...|..."},       {"€", "..###|.#...|####.|.#...|####.|.#...|..###"},
    {"$", ".#.|###|#..|###|..#|###|.#."},        {"£", "..##|.#..|.#..|###.|.#..|.#..|####"},
};
constexpr Glyph SMALL[] = {    // 5 high, for what does not fit in the big one
    {"0", "###|#.#|#.#|#.#|###"}, {"1", ".#.|##.|.#.|.#.|###"}, {"2", "###|..#|###|#..|###"}, {"3", "###|..#|.##|..#|###"},
    {"4", "#.#|#.#|###|..#|..#"}, {"5", "###|#..|###|..#|###"}, {"6", "###|#..|###|#.#|###"}, {"7", "###|..#|.#.|.#.|.#."},
    {"8", "###|#.#|###|#.#|###"}, {"9", "###|#.#|###|..#|###"},
    {"A", ".#.|#.#|###|#.#|#.#"}, {"B", "##.|#.#|##.|#.#|##."}, {"C", ".##|#..|#..|#..|.##"}, {"D", "##.|#.#|#.#|#.#|##."},
    {"E", "###|#..|##.|#..|###"}, {"F", "###|#..|##.|#..|#.."}, {"G", ".##|#..|#.#|#.#|.##"}, {"H", "#.#|#.#|###|#.#|#.#"},
    {"I", "#|#|#|#|#"},           {"J", "..#|..#|..#|#.#|.#."}, {"K", "#.#|#.#|##.|#.#|#.#"}, {"L", "#..|#..|#..|#..|###"},
    {"M", "#...#|##.##|#.#.#|#...#|#...#"}, {"N", "#..#|##.#|#.##|#..#|#..#"}, {"O", ".#.|#.#|#.#|#.#|.#."}, {"P", "##.|#.#|##.|#..|#.."},
    {"Q", ".#.|#.#|#.#|.#.|..#"}, {"R", "##.|#.#|##.|#.#|#.#"}, {"S", ".##|#..|.#.|..#|##."}, {"T", "###|.#.|.#.|.#.|.#."},
    {"U", "#.#|#.#|#.#|#.#|###"}, {"V", "#.#|#.#|#.#|#.#|.#."}, {"W", "#...#|#...#|#.#.#|##.##|#...#"}, {"X", "#.#|#.#|.#.|#.#|#.#"},
    {"Y", "#.#|#.#|.#.|.#.|.#."}, {"Z", "###|..#|.#.|#..|###"}, {"Ä", "#.#|.#.|#.#|###|#.#"}, {"Ö", "#.#|...|###|#.#|###"},
    {"Ü", "#.#|...|#.#|#.#|###"}, {"g", ".##|#.#|.##|..#|##."}, {"h", "#..|#..|##.|#.#|#.#"}, {"m", ".....|.....|####.|#.#.#|#.#.#"},
    {"-", "..|..|##|..|.."},      {":", ".|#|.|#|."},           {".", ".|.|.|.|#"},           {"%", "#.#|..#|.#.|#..|#.#"}, {"€", ".##|#..|###|#..|.##"},
    {"/", "..#|..#|.#.|#..|#.."}, {"?", "###|..#|.#.|...|.#."}, {"!", "#|#|#|.|#"},           {" ", "..|..|..|..|.."},
};

struct Font { const Glyph *set; int n, high; };
constexpr Font FBIG{BIG, sizeof BIG / sizeof *BIG, 7}, FSMALL{SMALL, sizeof SMALL / sizeof *SMALL, 5};

// the next character (UTF-8), capitals when the font has no small one
inline const Glyph *glyph(const Font &f, const char *&p) {
  int len = (*p & 0x80) == 0 ? 1 : (*p & 0xE0) == 0xC0 ? 2 : (*p & 0xF0) == 0xE0 ? 3 : 4;
  char c[5] = {0};
  for (int i = 0; i < len && *p; i++) c[i] = *p++;
  for (int pass = 0; pass < 2; pass++) {
    for (int i = 0; i < f.n; i++) if (!strcmp(f.set[i].c, c)) return &f.set[i];
    if (len == 1 && c[0] >= 'a' && c[0] <= 'z') c[0] -= 32;
    else if (len == 2 && (uint8_t) c[0] == 0xC3 && (uint8_t) c[1] >= 0xA0) c[1] -= 0x20;     // ü -> Ü
  }
  return nullptr;
}
inline int glyph_w(const Glyph *g) { return g ? (int) (strchr(g->rows, '|') - g->rows) : 0; }
inline int width(const Font &f, const std::string &s) {
  int w = 0;
  for (const char *p = s.c_str(); *p;) if (const Glyph *g = glyph(f, p)) w += glyph_w(g) + 1;
  return w ? w - 1 : 0;
}

// ---------------------------------------------------------------- what can be shown

enum Kind : uint8_t {
  CLOCK,      // the time; while something prints, its progress as a line below
  PRINT,      // how far the print is, then how long it still takes
  SPOOL,      // a scanned spool: its color and its slot
  PUT_BACK,   // the same, an arrow points to the slot
  NEW,        // a spool PixxelSpool does not have yet: text, then the slot it proposes
  UNKNOWN,    // a tag it does not know
  WEIGHT,     // on the scale: what is left (grams, with the unit in text) and how full it is
  NOTE,       // a symbol and a word: empty, done, error
  CLIMATE,    // temperature, then humidity of the room
  LOGO,       // after switching on
  MESSAGE,    // running text (its address, until it is paired)
};
enum Sign : uint8_t { S_NONE, S_EMPTY, S_DONE, S_ERROR, S_WARN, S_DROP, S_TIME, S_PRINTER, S_FOLDER };

struct View {
  Kind kind = CLOCK;
  std::vector<Rgb> colors;      // of the filament, several for multicolor
  std::string text, text2;      // slot, word, time
  Sign sign = S_NONE;
  float pct = -1;               // print progress or what is left on the spool, below 0: none
  int grams = 0;
  bool steady = true, offline = false;
  bool same(const View &o) const {        // changes within a view run on, another view slides in
    return kind == o.kind && (kind == CLOCK || kind == PRINT || kind == WEIGHT || kind == CLIMATE || kind == LOGO || (text == o.text && text2 == o.text2 && sign == o.sign));
  }
};

class Face {
 public:
  Rgb px[H][W];

  void show(const View &v, uint32_t now) {
    if (!v.same(this->view_)) {
      this->old_ = this->view_; this->old_since_ = this->since_;
      this->since_ = this->slide_ = now; this->sliding_ = true; this->shown_g_ = 0;
    }
    this->view_ = v;
  }
  const View &view() const { return this->view_; }

  void render(uint32_t now) {
    for (auto &row : this->px) for (auto &p : row) p = Rgb();
    float s = this->sliding_ ? (now - this->slide_) / 280.0f : 1;
    if (s >= 1) { this->sliding_ = false; this->dy_ = 0; this->draw(this->view_, now - this->since_, now); return; }
    s = 1 - (1 - s) * (1 - s);
    int up = lroundf(s * (H + 1));
    this->dy_ = -up; this->draw(this->old_, now - this->old_since_, now);
    this->dy_ = H + 1 - up; this->draw(this->view_, now - this->since_, now);
    this->dy_ = 0;
  }

 protected:
  View view_, old_;
  uint32_t since_ = 0, old_since_ = 0, slide_ = 0;
  bool sliding_ = false;
  int dy_ = 0;
  float shown_g_ = 0;

  void set(int x, int y, Rgb c) { y += this->dy_; if (x >= 0 && x < W && y >= 0 && y < H) this->px[y][x] = c; }

  int text(const Font &f, int x, int y, const std::string &s, Rgb c, int from = 0, int to = W) {
    for (const char *p = s.c_str(); *p;) {
      const Glyph *g = glyph(f, p);
      if (!g) continue;
      int gx = 0, gy = 0;
      for (const char *q = g->rows; *q; q++) {
        if (*q == '|') { gx = 0; gy++; continue; }
        if (*q == '#' && x + gx >= from && x + gx < to) this->set(x + gx, y + gy, c);
        gx++;
      }
      x += glyph_w(g) + 1;
    }
    return x;
  }

  // a word in the room from..to: big, small, or running through when it is too long
  void fit(int from, int to, const std::string &s, Rgb c, uint32_t t, bool center = true) {
    int room = to - from, w = width(FBIG, s);
    if (w <= room) { this->text(FBIG, from + (center ? (room - w) / 2 : 0), 0, s, c); return; }
    w = width(FSMALL, s);
    if (w <= room) { this->text(FSMALL, from + (center ? (room - w) / 2 : 0), 1, s, c); return; }
    int way = w + 10, x = t < 900 ? 0 : (int) ((t - 900) / SCROLL_MS) % way;     // slowly: easier to read
    this->text(FSMALL, from - x, 1, s, c, from, to);
    this->text(FSMALL, from - x + way, 1, s, c, from, to);
  }

  // a spool from the front, 7x7: filament around a hub. Black filament gets a grey edge, several colors turn
  void spool(int x, int y, const std::vector<Rgb> &cols, uint32_t t, bool turning, float dim = 1) {
    static const char *const SHAPE[7] = {"..###..", ".#####.", "##...##", "##...##", "##...##", ".#####.", "..###.."};
    float turn = turning ? t / 900.0f * 6.2832f : t / 4200.0f * 6.2832f;
    for (int i = 0; i < 7; i++) for (int j = 0; j < 7; j++) {
      if (SHAPE[i][j] != '#') continue;
      float a = atan2f(i - 3, j - 3) - turn, u = a / 6.2832f - floorf(a / 6.2832f);
      Rgb c = cols.empty() ? QUIET : cols[std::min((int) (u * cols.size()), (int) cols.size() - 1)];
      bool edge = i == 0 || i == 6 || j == 0 || j == 6 || (i % 4 == 1 && j % 4 == 1);
      if (c.light() < 30) c = edge ? Rgb(88, 88, 92) : Rgb(30, 30, 34);
      else if (cols.size() == 1) c = mix(c, WHITE, u > 0.86f ? 0.7f : 0.0f);      // a glint runs around: fast at first, then slowly
      this->set(x + j, y + i, dim < 1 ? c.dim(dim) : c);
    }
  }
  void empty_spool(int x, int y, Rgb c) {
    static const char *const SHAPE[7] = {"..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###.."};
    for (int i = 0; i < 7; i++) for (int j = 0; j < 7; j++) if (SHAPE[i][j] == '#') this->set(x + j, y + i, c);
  }
  void shape(int x, int y, const char *const *rows, int n, Rgb c) {
    for (int i = 0; i < n; i++) for (int j = 0; rows[i][j]; j++) if (rows[i][j] == '#') this->set(x + j, y + i, c);
  }
  void bar(float pct, Rgb c, uint32_t t) {        // the bottom line; its last pixel fades in
    float w = std::clamp(pct, 0.0f, 100.0f) / 100 * W * std::min(1.0f, t / 600.0f);
    for (int x = 0; x < W; x++) this->set(x, 7, mix(TRACK, c, std::clamp(w - x, 0.0f, 1.0f)));
  }
  static Rgb main_color(const View &v) { return v.colors.empty() || v.colors[0].light() < 30 ? WHITE : v.colors[0]; }

  void draw(const View &v, uint32_t t, uint32_t now) {
    switch (v.kind) {
      case CLOCK: {
        std::string s = v.text.empty() ? "--:--" : v.text;
        size_t colon = s.find(':');
        int w = width(FBIG, s), x = (W - w) / 2;
        if (colon == std::string::npos) { this->text(FBIG, x, 0, s, WHITE); }
        else {
          x = this->text(FBIG, x, 0, s.substr(0, colon), WHITE);
          x = this->text(FBIG, x, 0, ":", mix(WHITE, QUIET, 0.5f - 0.5f * cosf(now / 1000.0f * 3.1416f)));
          this->text(FBIG, x, 0, s.substr(colon + 1), WHITE);
        }
        if (v.pct >= 0) this->bar(v.pct, PINK, t);
        if (v.offline && now / 700 % 2) this->set(31, 0, RED);
        break;
      }
      case PRINT: {
        this->bar(v.pct, PINK, t);
        // a nozzle lays one line after the other
        int step = now / 90 % 14, nx = step < 7 ? step : 13 - step;
        static const char *const NOZZLE[3] = {"###", "###", ".#."};
        this->shape(nx, 0, NOZZLE, 3, QUIET);
        this->set(nx + 1, 3, main_color(v));
        for (int x = 0; x < 9; x++) { this->set(x, 5, main_color(v).dim(0.55f)); if (step < 7 ? x <= nx + 1 : x >= nx + 1) this->set(x, 4, main_color(v)); }
        bool left = !v.text.empty() && t / 4000 % 2;
        std::string s = left ? v.text : std::to_string((int) v.pct) + "%";     // time left (hh:mm) or, text2 "at", when it is done
        this->fit(10, W, s, WHITE, t);
        break;
      }
      case SPOOL: case PUT_BACK: {
        Rgb c = v.kind == SPOOL ? WHITE : AMBER;
        int tw = width(FBIG, v.text), x = 0;
        bool arrow = v.kind == PUT_BACK && tw <= 20, wide = tw > 24 && tw <= W;      // wide: the color is the line below
        if (v.kind == SPOOL && t < 380) {          // its color runs over the whole display once
          int edge = t * 46 / 380;
          for (int y = 0; y < H; y++) for (int i = 0; i < W; i++) {
            int d = edge - i - abs(y - 3);
            if (d >= 0 && d < 14) this->set(i, y, (v.colors.empty() ? WHITE : v.colors[i * v.colors.size() / W].light() < 30 ? Rgb(60, 60, 66) : v.colors[i * v.colors.size() / W]).dim(1 - d / 14.0f));
          }
          if (edge < 14) break;
        }
        if (wide) {
          this->text(FBIG, (W - tw) / 2, 0, v.text, c);
          for (int i = 0; i < W; i++) {
            Rgb f = v.colors.empty() ? QUIET : v.colors[i * v.colors.size() / W];
            this->set(i, 7, f.light() < 30 ? Rgb(70, 70, 76) : f);
          }
          break;
        }
        if (tw + 8 < W && !arrow) x = (W - tw - 8) / 2;
        // put back: the spool pulses, the slot stays steady to be read
        this->spool(x, 0, v.colors, t, t < 1700, v.kind == PUT_BACK ? 0.3f + 0.7f * (0.5f + 0.5f * cosf(t / 1200.0f * 6.2832f)) : 1);
        if (arrow) {
          static const char *const CHEVRON[5] = {"#..", ".#.", "..#", ".#.", "#.."};
          this->shape(8, 1, CHEVRON, 5, AMBER);
          this->fit(12, W, v.text, c, t);
        } else this->fit(x + 8, W, v.text, c, t, x == 0);
        break;
      }
      case NEW: {
        bool place = !v.text2.empty() && t > 1800;
        int k = place ? std::min(8, (int) (t - 1800) / 30) : 0;       // the slot rolls in from below
        this->spool(0, 0, v.colors, t, t < 1700);
        int keep = this->dy_;
        if (k < 8) { this->dy_ = keep - k; this->fit(8, W, v.text, GREEN, t); }
        if (place) { this->dy_ = keep + 8 - k; this->fit(8, W, v.text2, WHITE, t - 1800); }
        this->dy_ = keep;
        break;
      }
      case UNKNOWN: {
        float b = 0.45f + 0.55f * (0.5f + 0.5f * cosf(t / 900.0f * 6.2832f));
        static const char *const ASK[7] = {".###.", "#...#", "....#", "..##.", "..#..", ".....", "..#.."};
        this->shape(1, 0, ASK, 7, AMBER.dim(b));
        this->fit(8, W, v.text, AMBER, t);
        break;
      }
      case WEIGHT: {
        this->shown_g_ += (v.grams - this->shown_g_) * 0.25f;          // runs up to the value
        if (fabsf(v.grams - this->shown_g_) < 1) this->shown_g_ = v.grams;
        std::string n = std::to_string((int) lroundf(this->shown_g_));
        // grams without their unit: a "g" of 5 pixels has no room for its tail and reads as a blot; ounces keep "oz"
        const std::string unit = v.text == "g" ? "" : v.text;
        int w = width(FBIG, n) + (unit.empty() ? 0 : 1 + width(FSMALL, unit)), x = W - w;
        Rgb c = v.steady ? WHITE : QUIET;
        if (w <= 24) { this->spool(0, 0, v.colors, t, t < 1700 || !v.steady); x = 8 + (24 - w) / 2; }
        x = this->text(FBIG, x, 0, n, c);
        if (!unit.empty()) this->text(FSMALL, x, 2, unit, QUIET);
        if (v.pct >= 0) this->bar(v.pct, v.pct <= 10 ? RED : main_color(v), t);
        break;
      }
      case NOTE: {
        static const char *const TICK[7] = {".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."};
        static const char *const CROSS[7] = {"##...##", ".##.##.", "..###..", "...#...", "..###..", ".##.##.", "##...##"};
        static const char *const ALERT[7] = {"...#...", "...#...", "..###..", "..#.#..", ".##.##.", ".#####.", "###.###"};
        static const char *const DROP[7] = {"...#...", "..###..", "..###..", ".#####.", "#######", "#######", ".#####."};
        static const char *const GLASS[7] = {"#######", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#.#.#.", "#######"};       // how long it took
        static const char *const PRINTER[7] = {"#######", "#.....#", "#.###.#", "#..#..#", "#.....#", "#######", "......."};
        static const char *const FOLDER[7] = {".......", "###....", "#######", "#.....#", "#.....#", "#######", "......."};       // its project
        Rgb c = v.sign == S_DONE ? GREEN : v.sign == S_ERROR ? RED : v.sign == S_WARN ? AMBER : v.sign == S_EMPTY ? RED : v.sign == S_DROP ? BLUE : WHITE;
        float b = v.sign == S_DONE || v.sign == S_TIME || v.sign == S_PRINTER || v.sign == S_FOLDER || t > 2400 ? 1 : 0.35f + 0.65f * (0.5f + 0.5f * cosf(t / 600.0f * 6.2832f));
        int ox = v.text.empty() ? (W - 7) / 2 : 0;          // a sign alone (a finished print: the tick says it): in the middle
        if (v.sign == S_EMPTY) this->empty_spool(ox, 0, c.dim(b));
        else if (v.sign == S_DONE) { for (int x = 0; x < 7; x++) for (int y = 0; y < 7; y++) if (TICK[y][x] == '#' && x * 70 < (int) t - 250) this->set(ox + x, y, c); }
        else if (v.sign == S_TIME || v.sign == S_PRINTER || v.sign == S_FOLDER) this->shape(ox, 0, v.sign == S_TIME ? GLASS : v.sign == S_FOLDER ? FOLDER : PRINTER, 7, QUIET);
        else if (v.sign != S_NONE) this->shape(ox, 0, v.sign == S_ERROR ? CROSS : v.sign == S_DROP ? DROP : ALERT, 7, c.dim(b));
        this->fit(v.sign == S_NONE ? 0 : 8, W, v.text, v.sign == S_EMPTY ? WHITE : c, t);
        break;
      }
      case CLIMATE: {            // text: temperature, text2: humidity ("" = this sensor does not answer)
        bool hum = v.text.empty() || (!v.text2.empty() && t / (uint32_t) std::max(1500, v.grams > 0 ? v.grams : 4000) % 2);     // grams: ms of each half
        static const char *const THERMO[8] = {"..#..", ".#.#.", ".#.#.", ".###.", ".###.", "#####", "#####", ".###."};
        static const char *const DROP[7] = {"...#...", "..###..", "..###..", ".#####.", "#######", "#######", ".#####."};
        if (hum) this->shape(0, 0, DROP, 7, BLUE);
        else {
          this->shape(1, 0, THERMO, 8, AMBER);
          this->set(3, 1, TRACK); this->set(3, 2, TRACK);
        }
        this->fit(8, W, hum ? v.text2 : v.text, WHITE, t);
        break;
      }
      case LOGO: {                                  // PixxelSpool's pink xx jump once, one after the other
        int x = 5;
        for (int i = 0; i < 6; i++) {
          std::string s(1, "PIXXEL"[i]);
          bool xx = i == 2 || i == 3;
          float u = ((int) t - 700 - (i - 2) * 140) / 420.0f;
          int hop = xx && u > 0 && u < 1 ? lroundf(sinf(u * 3.1416f) * 2) : 0;
          this->text(FSMALL, x, 2 - hop, s, xx ? PINK : WHITE);
          x += width(FSMALL, s) + 1;
        }
        break;
      }
      case MESSAGE:
        this->fit(0, W, v.text, WHITE, t);
        break;
    }
  }
};

}  // namespace clockface
