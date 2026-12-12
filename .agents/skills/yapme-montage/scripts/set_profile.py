"""Merge a validated, partial style update into the YAPme rulebook."""
import argparse
import json
from pathlib import Path
import re
import tempfile

LIMITS = {
    "minPauseSeconds": (.22, 3), "keepBeforePhraseSeconds": (.04, .6), "keepAfterPhraseSeconds": (.04, .6),
    "wordsPerCue": (1, 12), "cueSeconds": (.35, 6), "textY": (5, 95), "textSize": (2, 16),
    "cameraZoom": (0, 35), "textScale": (.7, 1.4),
    "accentInterval": (1, 60), "accentHold": (.35, 5),
}
ANIMATIONS = (
    "Без анимации|По словам|Одно слово|Караоке|Печать|Ударение|Прыжки|Смена слов|Появление|Подъём|"
    "Слева|Справа|Пружина|Поворот|Из центра|Проявка|Наезд|Затухание|Вниз|Вправо|Сжатие|Шторка|"
    "Отдаление|Пульс|Парение|Качели|Дрожь|Маятник"
).split("|")


def valid(key, value):
    if key in LIMITS:
        lo, hi = LIMITS[key]
        return (type(value) in (float, int) and lo <= value <= hi
                and (key != "wordsPerCue" or type(value) is int))
    if key in ("textColor", "background"):
        return (key == "background" and value == "transparent") or (
            isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value))
    return key == "animation" and value in ANIMATIONS


def set_profile(path, style, values):
    book = json.loads(path.read_text(encoding="utf-8"))
    row = book["styles"][style]
    if not isinstance(values, dict) or not values:
        raise ValueError("Нужен непустой объект JSON")
    for key, value in values.items():
        if not valid(key, value):
            raise ValueError(f"Недопустимый параметр {key} = {value!r}")
    if any(row.get(k) != v for k, v in values.items()):
        row.update(values)
        book["version"] += 1
        data = json.dumps(book, ensure_ascii=False, indent=2, allow_nan=False)
        with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as out:
            out.write(data + "\n")
        tmp = Path(out.name)
        tmp.chmod(path.stat().st_mode & 0o777)
        tmp.replace(path)
    print(json.dumps({"version": book["version"], style: row}, ensure_ascii=False))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("style", choices=(
        "clean", "pulse", "facts", "meme", "story", "collage", "editorial", "neon",
        "minimal", "poster", "note", "mint", "album", "headline", "glass",
    ))
    cli.add_argument("changes", type=json.loads)
    root = Path(__file__).resolve().parents[4]
    source = root / "frontend/public/assets/montage-rules.json"
    cli.add_argument("--file", type=Path, default=source if source.is_file() else root / "assets/montage-rules.json")
    args = cli.parse_args()
    set_profile(args.file, args.style, args.changes)
