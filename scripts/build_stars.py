#!/usr/bin/env python3
"""Bake the stars view.

  build_stars.py HYG.csv planets.csv sky.json OUT_DIR [OEC_DIR]

HYG.csv      github.com/astronexus/HYG-Database, hygdata_v41.csv (CC BY-SA 4.0)
planets.csv  NASA Exoplanet Archive, pscomppars, columns as in fetch-planets.mjs
sky.json     public/deep/sky.json, for the constellation figures
OEC_DIR      optional: open_exoplanet_catalogue, for transit times and measured masses (MIT)

Writes stars.json (positions, brightness, colour), names.json, planets.json, figures.json.
stars.json, names.json and figures.json come from HYG, so they carry its licence, CC BY-SA 4.0.
"""

import base64, csv, datetime, glob, json, math, os, re, sys
import xml.etree.ElementTree as ET
import numpy as np

hyg, planets, sky, out = sys.argv[1:5]
oec = sys.argv[5] if len(sys.argv) > 5 else None
LY = 3.261563777
EPS = math.radians(23.4392911)
CE, SE = math.cos(EPS), math.sin(EPS)
NOW = datetime.datetime.now(datetime.timezone.utc).timestamp() / 86400 + 2440587.5  # Julian date today


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def scene(x, y, z):
    """Equatorial J2000 to the page's axes: ecliptic, y north, x to the equinox."""
    ye, ze = y * CE + z * SE, -y * SE + z * CE
    return x, ze, -ye


def sig(v, n=4):
    return None if v is None else float(f"{v:.{n}g}")


GREEK = dict(
    Alp="Alpha",
    Bet="Beta",
    Gam="Gamma",
    Del="Delta",
    Eps="Epsilon",
    Zet="Zeta",
    Eta="Eta",
    The="Theta",
    Iot="Iota",
    Kap="Kappa",
    Lam="Lambda",
    Mu="Mu",
    Nu="Nu",
    Xi="Xi",
    Omi="Omicron",
    Pi="Pi",
    Rho="Rho",
    Sig="Sigma",
    Tau="Tau",
    Ups="Upsilon",
    Phi="Phi",
    Chi="Chi",
    Psi="Psi",
    Ome="Omega",
)
GEN = dict(
    And="Andromedae",
    Ant="Antliae",
    Aps="Apodis",
    Aqr="Aquarii",
    Aql="Aquilae",
    Ara="Arae",
    Ari="Arietis",
    Aur="Aurigae",
    Boo="Boötis",
    Cae="Caeli",
    Cam="Camelopardalis",
    Cnc="Cancri",
    CVn="Canum Venaticorum",
    CMa="Canis Majoris",
    CMi="Canis Minoris",
    Cap="Capricorni",
    Car="Carinae",
    Cas="Cassiopeiae",
    Cen="Centauri",
    Cep="Cephei",
    Cet="Ceti",
    Cha="Chamaeleontis",
    Cir="Circini",
    Col="Columbae",
    Com="Comae Berenices",
    CrA="Coronae Australis",
    CrB="Coronae Borealis",
    Crv="Corvi",
    Crt="Crateris",
    Cru="Crucis",
    Cyg="Cygni",
    Del="Delphini",
    Dor="Doradus",
    Dra="Draconis",
    Equ="Equulei",
    Eri="Eridani",
    For="Fornacis",
    Gem="Geminorum",
    Gru="Gruis",
    Her="Herculis",
    Hor="Horologii",
    Hya="Hydrae",
    Hyi="Hydri",
    Ind="Indi",
    Lac="Lacertae",
    Leo="Leonis",
    LMi="Leonis Minoris",
    Lep="Leporis",
    Lib="Librae",
    Lup="Lupi",
    Lyn="Lyncis",
    Lyr="Lyrae",
    Men="Mensae",
    Mic="Microscopii",
    Mon="Monocerotis",
    Mus="Muscae",
    Nor="Normae",
    Oct="Octantis",
    Oph="Ophiuchi",
    Ori="Orionis",
    Pav="Pavonis",
    Peg="Pegasi",
    Per="Persei",
    Phe="Phoenicis",
    Pic="Pictoris",
    Psc="Piscium",
    PsA="Piscis Austrini",
    Pup="Puppis",
    Pyx="Pyxidis",
    Ret="Reticuli",
    Sge="Sagittae",
    Sgr="Sagittarii",
    Sco="Scorpii",
    Scl="Sculptoris",
    Sct="Scuti",
    Ser="Serpentis",
    Sex="Sextantis",
    Tau="Tauri",
    Tel="Telescopii",
    Tri="Trianguli",
    TrA="Trianguli Australis",
    Tuc="Tucanae",
    UMa="Ursae Majoris",
    UMi="Ursae Minoris",
    Vel="Velorum",
    Vir="Virginis",
    Vol="Volantis",
    Vul="Vulpeculae",
)
SUP = str.maketrans("123456789", "¹²³⁴⁵⁶⁷⁸⁹")


def names(r):
    o, g = [], GEN.get(r["con"], "")
    if r["proper"]:
        o.append(r["proper"])
    if r["bayer"] and g:
        b = r["bayer"].split("-")
        o.append((GREEK.get(b[0], b[0]) + (b[1].translate(SUP) if len(b) > 1 else "") + " " + g))
    if r["flam"] and g:
        o.append(r["flam"] + " " + g)
    if r["gl"]:
        o.append(re.sub(r"^(Gl|GJ|NN|Wo)\s*", lambda m: m[1] + " ", r["gl"]).strip())
    seen = []
    [seen.append(x) for x in o if x not in seen]
    return seen


# ---------- stars with a measured distance ----------
S = []
skipped = 0
for r in csv.DictReader(open(hyg, encoding="utf-8")):
    d = num(r["dist"])
    m = num(r["mag"])
    if r["id"] == "0":
        continue
    if not d or d <= 0 or d >= 100000 or m is None:
        skipped += 1
        continue
    p = scene(num(r["x"]) * LY, num(r["y"]) * LY, num(r["z"]) * LY)
    S.append(
        dict(
            p=p,
            m=m,
            M=num(r["absmag"]),
            ci=num(r["ci"]),
            hip=int(r["hip"] or 0),
            n=names(r),
            sp=r["spect"].strip(),
            con=r["con"],
            hd=r["hd"],
            proper=bool(r["proper"]),
        )
    )
print("stars with a distance", len(S), "without", skipped)

# ---------- planets ----------
extra = {}
alias = {}
if oec:
    norm = lambda s: re.sub(r"[^a-z0-9+]", "", s.lower())
    for f in glob.glob(os.path.join(oec, "systems*", "*.xml")):
        for pl in ET.parse(f).getroot().iter("planet"):
            t, P = pl.find("transittime"), pl.find("period")
            e = {}
            if t is not None and t.text and P is not None and P.text and num(t.text) and num(t.text) > 2.4e6:
                per = num(P.text)
                et = num(t.get("errorplus")) or 0.01
                ep = num(P.get("errorplus")) or 1e-4 * per
                k = (NOW + 700 - num(t.text)) / per
                if math.hypot(et, k * ep) / per < 0.05:
                    e["t0"], e["P"] = num(t.text), per  # still good to 5% of a lap two years from now
            if num(pl.findtext("mass")):
                e["mass"] = 1
            for n in pl.findall("name"):
                extra.setdefault(norm(n.text or ""), e)
        for st in ET.parse(f).getroot().iter("star"):
            ns = [n.text.strip() for n in st.findall("name") if n.text]
            good = [
                n
                for n in ns
                if re.match(r"(Kepler-\d+|K2-\d+|HD \d+|GJ \d+|Gliese \d+|HIP \d+|TOI-\d+|KOI-\d+|HR \d+|WASP-\d+)\b", n)
            ]
            for n in ns:
                alias.setdefault(norm(n), good)
    print("extra facts for", len(extra), "names")
else:
    norm = None
METH = {
    "Transit": "T",
    "Radial Velocity": "R",
    "Microlensing": "M",
    "Imaging": "I",
    "Transit Timing Variations": "V",
    "Eclipse Timing Variations": "E",
    "Astrometry": "A",
    "Orbital Brightness Modulation": "B",
    "Pulsar Timing": "P",
    "Pulsation Timing Variations": "P",
    "Disk Kinematics": "D",
}
fac = []
sysm = {}
rows = list(csv.DictReader(open(planets, encoding="utf-8")))
for r in rows:
    h = r["host_star"]
    s = sysm.setdefault(
        h,
        dict(
            n=h,
            ns=int(num(r["stars_in_system"]) or 1),
            d=None,
            ra=num(r["ra_degrees"]),
            de=num(r["dec_degrees"]),
            T=None,
            R=None,
            M=None,
            sp="",
            p=[],
        ),
    )
    for k, c in (("d", "distance_parsecs"), ("T", "star_temperature_k"), ("R", "star_radius_suns"), ("M", "star_mass_suns")):
        s[k] = s[k] if s[k] is not None else num(r[c])
    s["sp"] = s["sp"] or r["star_spectral_type"]
    P, a, ms, meth = (
        num(r["orbital_period_days"]),
        num(r["orbit_semi_major_axis_au"]),
        num(r["star_mass_suns"]),
        METH.get(r["discovery_method"], "?"),
    )
    made = 0
    if a is None and P and ms:
        a = (ms * (P / 365.25) ** 2) ** (1 / 3)
        made = 1
    if P is None and a and ms:
        P = 365.25 * math.sqrt(a**3 / ms)
        made = 2
    e = extra.get(norm(r["planet"]), {}) if norm else {}
    t0 = e.get("t0") if P and e.get("P") and abs(e["P"] - P) / P < 1e-3 else None
    # The composite table fills gaps with a mass-radius relation. Only a transit measures the size; radial velocity gives the least possible mass.
    rad = 1 if meth in "TB" else 0
    mas = (1 if e.get("mass") else 0) if meth == "T" else 2 if meth == "R" else 1 if meth in "MIVEAPD" else 0
    if r["discovery_facility"] not in fac:
        fac.append(r["discovery_facility"])
    s["p"].append(
        [
            r["planet"],
            int(num(r["discovery_year"])),
            meth,
            fac.index(r["discovery_facility"]),
            sig(P, 6),
            sig(a),
            made,
            sig(num(r["radius_earths"]), 3),
            rad,
            sig(num(r["mass_earths"]), 3),
            mas,
            sig(num(r["equilibrium_temperature_k"]), 3),
            round(t0 - 2451545, 4) if t0 else None,
            sig(e.get("P"), 9) if t0 else None,
        ]
    )
for s in sysm.values():  # Kepler-90 is filed under KOI-351; people know it by its planets
    a = s["p"][0][0]
    b = re.sub(r"\s+[a-z]$", "", a)
    if re.match(r"(KOI|KIC|EPIC|TIC|TOI)", s["n"]) and b != s["n"] and all(q[0].startswith(b) for q in s["p"]):
        s["alt"], s["n"] = s["n"], b
    ali = [n for n in alias.get(norm(s["n"]), []) if n != s["n"]] if norm else []
    k = next((n for n in ali if re.match(r"(Kepler|K2)-", n)), None)
    if s["n"].startswith("KOI") and k:
        ali = [s["n"]] + [n for n in ali if n != k]
        old = s["n"]
        s["n"] = k
        [q.__setitem__(0, k + q[0][len(old) :]) for q in s["p"] if q[0].startswith(old)]
    s["ali"] = ([s["alt"]] if s.get("alt") else []) + ali[:3]
    # leave the system's name out of each planet's, unless they differ
    for q in s["p"]:
        q[0] = q[0][len(s["n"]) :] if q[0].startswith(s["n"] + " ") else q[0]
print("planets", len(rows), "hosts", len(sysm))

# ---------- put the planets' stars among the others ----------
X = np.array([s["p"] for s in S])
L = np.linalg.norm(X, axis=1)
U = X / L[:, None]
hit = 0
new = 0
lost = 0


def ci_of(T):  # Ballesteros, inverted by search
    lo, hi = -0.4, 2.4
    for _ in range(30):
        c = (lo + hi) / 2
        t = 4600 * (1 / (0.92 * c + 1.7) + 1 / (0.92 * c + 0.62))
        if t > T:
            lo = c
        else:
            hi = c
    return (lo + hi) / 2


byname = {}
for i, s in enumerate(S):
    for n in s["n"]:
        byname.setdefault(re.sub(r"\s", "", n.lower()), i)
for h, s in sysm.items():
    ra, de = math.radians(s["ra"]), math.radians(s["de"])
    u = np.array(scene(math.cos(de) * math.cos(ra), math.cos(de) * math.sin(ra), math.sin(de)))
    c = U @ u
    near = np.where(c > math.cos(math.radians(600 / 3600)))[0]
    best = None
    for i in near:
        q = L[i] / (s["d"] * LY) if s["d"] else 1
        sep = math.degrees(math.acos(min(1, c[i]))) * 3600
        # Close stars drift: Barnard's Star has moved four arcminutes since these catalogues' epochs parted.
        ok = sep < 60 and (0.6 < q < 1.6 or L[i] > 600) or (s["d"] and s["d"] < 30 and 0.95 < q < 1.05 and sep < 12 * 25)
        if ok and (best is None or sep < best[0]):
            best = (sep, i)
    if best:
        i = int(best[1])
        hit += 1
        t = S[i]
        if "sys" in t:
            i = None
        else:
            t["sys"] = s
            s["i0"] = t
            if s["d"]:
                d = s["d"] * LY
                t["M"] = t["m"] - 5 * math.log10(s["d"] / 10)
                t["p"] = tuple(U[i] * d)
            continue
    if not s["d"]:
        lost += 1
        continue
    d = s["d"] * LY
    T, R = s["T"] or 5000, s["R"] or (s["M"] or 0.8) ** 0.9
    x = math.log10(max(T, 2300)) - 4
    bc = max(-6.5, -8.499 * x**4 + 13.421 * x**3 - 8.131 * x**2 - 3.901 * x - 0.438) if T > 3300 else -2.2 - (3300 - T) * 0.0036
    M = 4.74 - 2.5 * math.log10(R * R * (T / 5772) ** 4) - bc
    t = dict(
        p=tuple(u * d),
        m=M + 5 * math.log10(s["d"] / 10),
        M=M,
        ci=ci_of(T),
        hip=0,
        n=[],
        sp=s["sp"],
        con="",
        hd="",
        proper=False,
        sys=s,
    )
    S.append(t)
    s["i0"] = t
    new += 1
print("hosts already in HYG", hit, "added", new, "without a distance", lost)
S.sort(key=lambda s: s["m"])
for i, s in enumerate(S):
    s["i"] = i + 1  # 0 is the Sun

# ---------- write ----------
os.makedirs(out, exist_ok=True)
dump = lambda f, o: json.dump(o, open(os.path.join(out, f), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
n = len(S)
buf = np.zeros((n, 6), dtype="<u2")
P = np.array([s["p"] for s in S])
D = np.linalg.norm(P, axis=1)
v = P / np.abs(P).sum(axis=1)[:, None]
# octahedral direction, logarithmic distance, absolute magnitude, colour, Hipparcos number
ox, oz = v[:, 0].copy(), v[:, 2].copy()
neg = v[:, 1] < 0
fx = (1 - np.abs(oz)) * np.where(ox >= 0, 1, -1)
fz = (1 - np.abs(ox)) * np.where(oz >= 0, 1, -1)
ox[neg], oz[neg] = fx[neg], fz[neg]
D0, D1 = math.log(3), math.log(4e5)
buf[:, 0] = np.round((ox * 0.5 + 0.5) * 65535)
buf[:, 1] = np.round((oz * 0.5 + 0.5) * 65535)
buf[:, 2] = np.round((np.log(np.clip(D, 3, 4e5)) - D0) / (D1 - D0) * 65535)
buf[:, 3] = np.round(np.clip([s["M"] for s in S], -20, 30) * 1000 + 20000)
hip = np.array([s["hip"] for s in S])
ci = np.array([0.65 if s["ci"] is None else s["ci"] for s in S])
buf[:, 4] = hip & 0xFFFF
buf[:, 5] = (hip >> 16) | (np.round(np.clip((ci + 0.5) / 2.9, 0, 1) * 255).astype(int) << 8)
dump(
    "stars.json",
    dict(
        source="HYG Database v4.1, CC BY-SA 4.0, with planet hosts from the NASA Exoplanet Archive",
        count=n,
        d0=D0,
        d1=D1,
        b64=base64.b64encode(buf.tobytes()).decode(),
    ),
)
dump(
    "names.json",
    dict(
        source="HYG Database v4.1, CC BY-SA 4.0",
        names=[[s["i"], s["n"], s["sp"], s["con"], int(s["proper"])] for s in S if s["n"] or ("sys" in s and s["sp"])],
    ),
)
dump(
    "planets.json",
    dict(
        source="NASA Exoplanet Archive, composite parameters",
        updated=os.environ.get("PLANETS_DATE") or datetime.date.today().isoformat(),
        columns="name,year,method,facility,period_d,a_au,worked_out,radius_e,radius_measured,mass_e,mass_kind,temp_k,transit_d2000,transit_period",
        facilities=fac,
        systems=[
            dict(
                i=s["i0"]["i"] if "i0" in s else -1,
                n=s["n"],
                alt=s["ali"],
                ns=s["ns"],
                T=sig(s["T"]),
                R=sig(s["R"], 3),
                M=sig(s["M"], 3),
                sp=s["sp"],
                p=sorted(s["p"], key=lambda q: (q[5] is None, q[5] or 0)),
            )
            for s in sysm.values()
        ],
    ),
)
fig = []
miss = tot = 0
U = P / D[:, None]
mag = np.array([s["m"] for s in S])
bright = np.where(mag < 7.2)[0]
for name, rank, ra, de, lines in json.load(open(sky, encoding="utf-8"))["constellations"]:
    seg = []
    for l in lines:
        prev = None
        for a, d in l:
            a, d = math.radians(a), math.radians(d)
            u = np.array(scene(math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)))
            c = U[bright] @ u
            k = bright[c > math.cos(math.radians(0.2))]
            tot += 1
            i = int(k[np.argmin(mag[k])]) + 1 if len(k) else None
            miss += i is None
            if i and prev and i != prev:
                seg += [prev, i]
            prev = i or prev
    fig.append([name, rank, seg])
NOM = dict(
    And="Andromeda",
    Ant="Antlia",
    Aps="Apus",
    Aqr="Aquarius",
    Aql="Aquila",
    Ara="Ara",
    Ari="Aries",
    Aur="Auriga",
    Boo="Boötes",
    Cae="Caelum",
    Cam="Camelopardalis",
    Cnc="Cancer",
    CVn="Canes Venatici",
    CMa="Canis Major",
    CMi="Canis Minor",
    Cap="Capricornus",
    Car="Carina",
    Cas="Cassiopeia",
    Cen="Centaurus",
    Cep="Cepheus",
    Cet="Cetus",
    Cha="Chamaeleon",
    Cir="Circinus",
    Col="Columba",
    Com="Coma Berenices",
    CrA="Corona Australis",
    CrB="Corona Borealis",
    Crv="Corvus",
    Crt="Crater",
    Cru="Crux",
    Cyg="Cygnus",
    Del="Delphinus",
    Dor="Dorado",
    Dra="Draco",
    Equ="Equuleus",
    Eri="Eridanus",
    For="Fornax",
    Gem="Gemini",
    Gru="Grus",
    Her="Hercules",
    Hor="Horologium",
    Hya="Hydra",
    Hyi="Hydrus",
    Ind="Indus",
    Lac="Lacerta",
    Leo="Leo",
    LMi="Leo Minor",
    Lep="Lepus",
    Lib="Libra",
    Lup="Lupus",
    Lyn="Lynx",
    Lyr="Lyra",
    Men="Mensa",
    Mic="Microscopium",
    Mon="Monoceros",
    Mus="Musca",
    Nor="Norma",
    Oct="Octans",
    Oph="Ophiuchus",
    Ori="Orion",
    Pav="Pavo",
    Peg="Pegasus",
    Per="Perseus",
    Phe="Phoenix",
    Pic="Pictor",
    Psc="Pisces",
    PsA="Piscis Austrinus",
    Pup="Puppis",
    Pyx="Pyxis",
    Ret="Reticulum",
    Sge="Sagitta",
    Sgr="Sagittarius",
    Sco="Scorpius",
    Scl="Sculptor",
    Sct="Scutum",
    Ser="Serpens",
    Sex="Sextans",
    Tau="Taurus",
    Tel="Telescopium",
    Tri="Triangulum",
    TrA="Triangulum Australe",
    Tuc="Tucana",
    UMa="Ursa Major",
    UMi="Ursa Minor",
    Vel="Vela",
    Vir="Virgo",
    Vol="Volans",
    Vul="Vulpecula",
)
dump("figures.json", dict(cons=NOM, left_out=skipped, source="d3-celestial figures matched to HYG stars", figures=fig))
print("figure points", tot, "unmatched", miss)
for f in ("stars", "names", "planets", "figures"):
    print(f, os.path.getsize(os.path.join(out, f + ".json")) // 1024, "KB")
