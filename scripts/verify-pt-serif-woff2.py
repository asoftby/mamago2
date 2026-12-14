"""Verify functional equivalence of our PT Serif webfont packaging.

Reproduce with fonttools[woff]==4.60.2: python3 scripts/verify-pt-serif-woff2.py --convert
Normal CI only reads files. No subsetting or hinting changes are permitted.
"""
from pathlib import Path
import sys
from fontTools.ttLib import TTFont
from fontTools.ttLib.woff2 import WOFF2FlavorData

ROOT = Path(__file__).resolve().parents[1] / "public/fonts"
REQUIRED = set(map(ord, "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюяІіЎў"))

for face in ("Regular", "Bold", "Italic", "BoldItalic"):
    source = ROOT / f"PT_Serif-Web-{face}.ttf"
    target = source.with_suffix(".woff2")
    if sys.argv[1:] == ["--convert"]:
        with TTFont(source, recalcBBoxes=False, recalcTimestamp=False) as font:
            font.flavor = "woff2"
            font.flavorData = WOFF2FlavorData(transformedTables=set())
            font.save(target, reorderTables=False)
    with TTFont(source) as original, TTFont(target) as web:
        assert web.flavor == "woff2", face
        assert web.flavorData.metaData is None and web.flavorData.privData is None, face
        assert set(web.reader.keys()) == set(original.reader.keys()) - {"DSIG"}, face
        for tag in web.reader.keys():
            if tag != "head":
                assert original.reader[tag] == web.reader[tag], (face, tag)
        # WOFF2 invalidates the original digital signature; the format requires
        # removal of DSIG and setting head bit 11. Only the checksum also differs.
        expected = bytearray(original.reader["head"])
        actual = bytearray(web.reader["head"])
        expected[8:12] = actual[8:12]
        expected[16:18] = (int.from_bytes(expected[16:18], "big") | (1 << 11)).to_bytes(2, "big")
        assert expected == actual, (face, "head")
        assert original.getBestCmap() == web.getBestCmap(), face
        assert REQUIRED <= set(web.getBestCmap()), (face, "Cyrillic coverage")
        assert target.stat().st_size < 130_000, face
        print(f"PASS {face}: {len(web.getGlyphOrder())} glyphs, {source.stat().st_size} -> {target.stat().st_size} bytes")
