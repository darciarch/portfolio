"""Runs the converter of KnotVision_v3 unchanged; only the files come from and go to the page."""
import os
import sys

sys.path.insert(0, REPO)

import numpy as np
from img2texcelle import Options, convert
from img2texcelle.output import palette_txt_path

runs = 0


def weave(image, o):
    global runs
    runs += 1
    folder = f"/tmp/run{runs}"
    os.makedirs(folder)
    source, target = f"{folder}/design.png", f"{folder}/design.bmp"
    with open(source, "wb") as f:
        f.write(bytes(image.to_py() if hasattr(image, "to_py") else image))
    options = Options(width_cm=float(o["width"]), height_cm=float(o["height"]), reed=float(o["reed"]),
                      density=float(o["density"]), colors=int(o["colors"]), symmetry=o["symmetry"],
                      sharpen=float(o["sharpen"]), min_area=int(o["min_area"]), stretch=bool(o["stretch"]))
    try:
        labels, palette = convert(source, target, options)
    except SystemExit as error:  # the converter's own messages for designs it cannot use
        raise RuntimeError(" ".join(str(error).split())) from None

    with open(target, "rb") as f:
        bmp = f.read()
    with open(palette_txt_path(target)) as f:
        text = f.read()
    counts = np.bincount(labels.ravel(), minlength=len(palette))
    return {
        "columns": int(labels.shape[1]), "rows": int(labels.shape[0]),
        "labels": labels.astype(np.uint8).tobytes(), "palette": palette.tolist(),
        "shares": (counts / labels.size).tolist(), "bmp": bmp, "text": text,
    }
