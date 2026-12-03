"""Bundle the in-Claude artifact into one HTML file: python3 artifact/build.py"""
import pathlib, re
root = pathlib.Path(__file__).resolve().parent
strip = lambda s: re.sub(r'^\s*import .*?;\s*$', '', re.sub(r'^export ', '', s, flags=re.M), flags=re.M)
js = "\n".join(strip((root / f).read_text()) for f in ["../chart.js", "../demo-data.js", "app.js"])
out = (root / "template.html").read_text().replace("/*BUNDLE*/", js.replace("</script", "<\\/script"))
(root / "quadrant-maker.html").write_text(out)
print("wrote", root / "quadrant-maker.html", len(out), "bytes")
