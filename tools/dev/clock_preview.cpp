// Draws the views of the clock (clock_face.h) on a computer: the small pictures in the window of the clock.
//   clang++ -std=c++17 -o /tmp/clock_preview tools/dev/clock_preview.cpp && /tmp/clock_preview > frames.json
// Output: {"view": {"ms": 50, "frames": ["<hex, 6 digits per pixel>", ...]}, ...}
#include <cstdio>
#include <functional>
#include "clock_face.h"
using namespace clockface;

static bool first = true;
static void film(const char *name, int seconds, const std::function<View(uint32_t)> &at, uint32_t before = 600) {
  Face f;
  View idle; idle.text = "13:42";
  f.show(idle, 0); f.render(0); f.render(400);
  printf("%s\"%s\":{\"ms\":50,\"frames\":[", first ? "{" : ",\n", name);
  first = false;
  for (uint32_t t = 0; t < (uint32_t) seconds * 1000; t += 50) {
    f.show(t < before ? idle : at(t - before), 1000 + t);
    f.render(1000 + t);
    printf("%s\"", t ? "," : "");
    for (auto &row : f.px) for (auto &p : row) printf("%02x%02x%02x", p.r, p.g, p.b);
    printf("\"");
  }
  printf("]}");
}
static View make(Kind k, std::vector<Rgb> c, const char *text = "", const char *text2 = "") {
  View v; v.kind = k; v.colors = c; v.text = text; v.text2 = text2; return v;
}

// the pictures for the settings window: the same views in the words of every language ("new-de" ...), made by clock_sprite.py
static void pictures() {
  const Rgb PINK(255, 60, 130), BLUE(10, 110, 255), ORANGE(255, 110, 20), GRN(0, 190, 80);
  auto note = [](Sign s, const char *w) { View v; v.kind = NOTE; v.sign = s; v.text = w; return v; };
  film("scan", 4, [&](uint32_t) { return make(SPOOL, {BLUE}, "A-2-3"); }, 0);
  film("back", 4, [&](uint32_t) { return make(PUT_BACK, {GRN}, "A-1-4"); }, 0);
  film("weight", 4, [&](uint32_t t) { View v = make(WEIGHT, {ORANGE}); v.grams = 742; v.steady = t > 600; v.pct = 74; return v; }, 0);
  film("clock", 4, [](uint32_t) { return make(CLOCK, {}, "13:42"); }, 0);
  film("line", 4, [](uint32_t) { View v = make(CLOCK, {}, "13:42"); v.pct = 47; return v; }, 0);
  film("print", 8, [&](uint32_t) { View v = make(PRINT, {PINK}, "01:23"); v.pct = 47; return v; }, 0);
  film("climate", 8, [](uint32_t) { return make(CLIMATE, {}, "21,5°", "47%"); }, 0);
  film("air", 4, [&](uint32_t) { return note(S_DROP, "62%"); }, 0);
  film("stock", 4, [&](uint32_t) { return make(SPOOL, {ORANGE}, "8%"); }, 0);
  static const char *const WORDS[5][7] = {{"de", "LEER", "FERTIG", "NEU", "UNBEKANNT", "PAUSE", "DÜSE VERSTOPFT"}, {"en", "EMPTY", "DONE", "NEW", "UNKNOWN", "PAUSE", "NOZZLE CLOGGED"},
                                          {"es", "VACIA", "LISTO", "NUEVA", "DESCONOCIDA", "PAUSA", "BOQUILLA OBSTRUIDA"}, {"fr", "VIDE", "FINI", "NEUF", "INCONNUE", "PAUSE", "BUSE BOUCHEE"},
                                          {"nl", "LEEG", "KLAAR", "NIEUW", "ONBEKEND", "PAUZE", "NOZZLE VERSTOPT"}};
  for (auto &w : WORDS) {
    std::string l = std::string("-") + w[0];
    film(("empty" + l).c_str(), 4, [&](uint32_t) { return note(S_EMPTY, w[1]); }, 0);
    // a finished print: done, then how long it took and the filament (pages, as clock_app.h shows them)
    film(("done" + l).c_str(), 8, [&](uint32_t t) { return t < 2000 ? note(S_DONE, "") : t < 5000 ? note(S_TIME, "02:14") : make(SPOOL, {PINK}, "34"); }, 0);
    film(("attention" + l).c_str(), 4, [&](uint32_t) { return note(S_ERROR, w[6]); }, 0);
  }
  printf("}\n");
}

int main(int argc, char **) {
  if (argc > 1) { pictures(); return 0; }
  const Rgb BLUE(10, 110, 255), ORANGE(255, 90, 10), BLACK(0, 0, 0), GRN(0, 190, 80);
  film("clock", 6, [](uint32_t) { return make(CLOCK, {}, "13:42"); });
  film("clock_print", 6, [](uint32_t) { View v = make(CLOCK, {}, "13:42"); v.pct = 47; return v; }, 0);
  film("print", 9, [&](uint32_t) { View v = make(PRINT, {ORANGE}, "01:23"); v.pct = 47; return v; });
  film("spool", 6, [&](uint32_t) { return make(SPOOL, {BLUE}, "S-2-3"); });
  film("spool_black", 6, [&](uint32_t) { return make(SPOOL, {BLACK}, "S-1-4"); });
  film("spool_multi", 6, [&](uint32_t) { return make(SPOOL, {Rgb(255, 30, 60), Rgb(255, 200, 0), Rgb(0, 120, 255)}, "K-3-1"); });
  film("spool_long", 6, [&](uint32_t) { return make(SPOOL, {GRN}, "S-2-11H"); });
  film("put_back", 6, [&](uint32_t) { return make(PUT_BACK, {BLUE}, "S-2-3"); });
  film("new", 7, [&](uint32_t) { return make(NEW, {GRN}, "NEU", "S-2-4"); });
  film("unknown", 8, [](uint32_t) { return make(UNKNOWN, {}, "UNBEKANNT"); });
  film("weight", 9, [&](uint32_t t) {
    View v = make(WEIGHT, {ORANGE});
    v.steady = t > 1800; v.grams = t < 400 ? 310 : t < 900 ? 655 : t < 1400 ? 760 : 743; v.pct = v.steady ? 74 : -1; return v;
  });
  film("weight_low", 6, [&](uint32_t) { View v = make(WEIGHT, {BLUE}); v.grams = 62; v.pct = 6; return v; });
  film("empty", 6, [](uint32_t) { View v = make(NOTE, {}, "LEER"); v.sign = S_EMPTY; return v; });
  film("done", 6, [](uint32_t) { View v = make(NOTE, {}, "FERTIG"); v.sign = S_DONE; return v; });
  film("error", 6, [](uint32_t) { View v = make(NOTE, {}, "FEHLER"); v.sign = S_ERROR; return v; });
  film("climate", 9, [](uint32_t) { return make(CLIMATE, {}, "21,5°", "47%"); });
  film("offline", 5, [](uint32_t) { View v = make(CLOCK, {}, "13:42"); v.offline = true; return v; }, 0);
  film("logo", 4, [](uint32_t) { return make(LOGO, {}); }, 0);
  film("address", 10, [](uint32_t) { return make(MESSAGE, {}, "192.168.1.50"); });
  printf("}\n");
}
