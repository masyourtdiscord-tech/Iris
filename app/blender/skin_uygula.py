# __GUN_NAME__ SKİN UYGULAYICI (Iris dışa aktarımı)
# ---------------------------------------------------------------------------
# Ne yapar: skin_SOL.png ve skin_SAG.png dosyalarını __GUN_NAME__ modeline giydirir,
# kameraları kurar, istersen önizleme resimlerini "onizleme" klasörüne kaydeder.
#
# Kullanım:
#   1) Blender'ı aç, üstten "Scripting" sekmesine geç.
#   2) Text Editor'de Open (Alt+O) -> bu dosyayı seç.
#   3) Aşağıdaki AYARLAR kısmında dosya adlarını kontrol et.
#   4) Run Script (Alt+P). Model yoksa kendisi yükler, varsa sadece dokuyu yeniler.
#   PNG'yi değiştirdikten sonra tekrar Run Script'e basman yeterli.
#
# Not: Cycles ile render alma (bilgisayarı kilitleyebilir). Script EEVEE'ye geçer,
# önizlemeleri de hızlı "viewport render" ile kaydeder.
# ---------------------------------------------------------------------------
import bpy, os, math
from mathutils import Vector

# ============================ AYARLAR ============================
KLASOR = ""                       # boş bırak: bu .py dosyasının olduğu klasör kullanılır
SKIN_SOL = "skin_SOL.png"         # sol taraf (namlu solda)
SKIN_SAG = "skin_SAG.png"         # sağ taraf (namlu sağda). "" yazarsan sol taraf aynalanıp iki tarafa da giyer
MTL_SOL = "mtl_SOL.png"           # R = metaliklik, G = pürüzlülük, B = vernik ("" yazarsan aşağıdaki sayılar)
MTL_SAG = "mtl_SAG.png"
YUKSEKLIK_SOL = "yukseklik_SOL.png"  # gri yükseklik haritası (128 = düz), hafif kabartma verir
YUKSEKLIK_SAG = "yukseklik_SAG.png"
KAZIMA_SOL = "__KAZIMA_SOL__"     # kazımaların normal haritası: oyuklar ışıkta gerçek derinlik gibi görünür (kazıma yoksa boş)
KAZIMA_SAG = "__KAZIMA_SAG__"
EMISYON_SOL = "isima_SOL.png"     # ışık saçan yerler (siyah = ışık yok, renk = o renkte parlar)
EMISYON_SAG = "isima_SAG.png"
EMISYON_GUCU = 3.0                # parlama gücü
SKIN_UST_SOL = "skin_ust_SOL.png"   # silahın üst / alt yüzleri: iki yarı ortada yumuşakça birleşir (Iris'te 🧵 Dikiş açıksa gelir;
SKIN_UST_SAG = "skin_ust_SAG.png"   # dosya yoksa üst / alt yüzler yan sayfaları okur)
MTL_UST_SOL = "mtl_ust_SOL.png"
MTL_UST_SAG = "mtl_ust_SAG.png"
KAZIMA_UST_SOL = "kazima_ust_SOL.png"
KAZIMA_UST_SAG = "kazima_ust_SAG.png"
PURUZLULUK = 0.35                # 0 = ayna gibi parlak, 1 = tam mat
METALIKLIK = 0.0                  # 0 = boya / plastik / seramik, 1 = çıplak metal
VERNIK = 0.15                     # üstteki şeffaf vernik katı (0 = yok, 1 = cam gibi)
KABARTMA = 0.4                    # yükseklik haritasının gücü
KAZIMA_GUCU = 1.0                 # 1 = Iris'teki derinlik, 0 = kazıma yok
MODEL_OBJ = "__MODEL__"           # klasördeki model (dışa aktarımla birlikte gelir)
NESNE_ADI = "__ID___Skin"
MATERYAL_ADI = "__ID___Skin_Mat"
KAMERALARI_KUR = True
ONIZLEME_KAYDET = True            # onizleme/ klasörüne sol, sag, 3/4 ve FPS görüntüsü
ONIZLEME_GENISLIK = 1920
# =================================================================

# Model ile doku arasındaki eşleme modelin kendi UV'lerinde (Iris yazar, Iris'in 3B önizlemesiyle aynı):
# "SOL" malzemeli yüzler skin_SOL.png'yi, "SAG" malzemeli yüzler skin_SAG.png'yi okur; üst / alt yüzler ortadan
# ikiye bölünüp yan sayfalar katlanmış gibi kaplanır (UST_SOL / UST_SAG malzemeleri varsa üst sayfaları okurlar). Aşağıdaki iki aralık yalnızca bilgi içindir.
U_Z = __U_Z__   # Z bu aralıkta -> doku x 0..1 (namlu ucu solda)
V_Y = __V_Y__   # Y bu aralıkta -> doku y 0..1 (alttan üste)
YAN_ORAN = __ASPECT__   # yan görünüş önizlemesinin yükseklik / genişlik oranı
TARAFLAR = ("SOL", "SAG")   # OBJ'deki malzeme adları (usemtl)
UST_TARAFLAR = ("UST_SOL", "UST_SAG")   # üst / alt yüzlerin malzemeleri (🧵 Dikiş açıkken dışa aktarılan modelde)
YUKLEME_MALZEMELERI = []    # OBJ yüklenirken yaratılan malzemeler (bizimkilerle değişince silinir)


def klasor():
    if KLASOR:
        return KLASOR
    try:
        t = bpy.context.space_data.text
        if t and t.filepath:
            return os.path.dirname(bpy.path.abspath(t.filepath))
    except Exception:
        pass
    return os.path.dirname(os.path.abspath(__file__))


def yol(ad):
    if not ad:
        return ""
    return ad if os.path.isabs(ad) else os.path.join(klasor(), ad)


def resim(ad, renkli=True):
    p = yol(ad)
    if not p:
        return None
    if not os.path.exists(p):
        raise FileNotFoundError("Dosya bulunamadı: " + p)
    img = None
    for i in bpy.data.images:
        if i.filepath and os.path.normcase(bpy.path.abspath(i.filepath)) == os.path.normcase(p):
            img = i
            img.reload()
            break
    if img is None:
        img = bpy.data.images.load(p)
    img.colorspace_settings.name = "sRGB" if renkli else "Non-Color"
    return img


def taraf_adi(mat):
    # "SOL" / "SAG" / "SOL.001" / "..._Skin_Mat_SAG" -> "SOL" ya da "SAG" (bilinmiyorsa None)
    if mat is None:
        return None
    ad = mat.name
    if "." in ad and ad.rsplit(".", 1)[1].isdigit():
        ad = ad.rsplit(".", 1)[0]
    ad = ad.upper()
    for t in UST_TARAFLAR + TARAFLAR:   # önce UST_*: "UST_SOL" de "_SOL" ile biter
        if ad == t or ad.endswith("_" + t):
            return t
    return None


def uygun(ob):
    # bu sürümün modeli mi: UV'leri ve SOL / SAG malzeme yuvaları var mı (eski dışa aktarımın modelinde ikisi de yok)
    if ob is None or ob.type != "MESH" or not ob.data.uv_layers:
        return False
    return set(taraf_adi(m) for m in ob.data.materials) >= set(TARAFLAR)


def model():
    ob = bpy.data.objects.get(NESNE_ADI)
    if uygun(ob):
        return ob
    if ob is not None:
        # eski Iris dışa aktarımından kalan model (UV'siz, tek malzeme): yenisi yüklenir
        me = ob.data
        bpy.data.objects.remove(ob)
        if me is not None and me.users == 0 and isinstance(me, bpy.types.Mesh):
            bpy.data.meshes.remove(me)
    p = yol(MODEL_OBJ)
    if not os.path.exists(p):
        raise FileNotFoundError("Model bulunamadı: " + p)
    once = set(bpy.data.objects)
    eski_mat = set(bpy.data.materials)
    # eksen çevirmeden yükle (mesh dosyadaki gibi kalsın), sonra nesneyi dik çevir; UV'ler ve SOL / SAG malzemeleri dosyadan gelir
    bpy.ops.wm.obj_import(filepath=p, forward_axis="Y", up_axis="Z")
    yeni = [o for o in bpy.data.objects if o not in once and o.type == "MESH"]
    if not yeni:
        raise RuntimeError("Model yüklenemedi: " + p)
    ob = max(yeni, key=lambda o: len(o.data.vertices))
    ob.name = NESNE_ADI
    ob.location = (0, 0, 0)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    for o in yeni:
        if o is not ob:
            bpy.data.objects.remove(o)
    if not uygun(ob):
        raise RuntimeError("Modelde UV ya da SOL / SAG malzemeleri yok: Iris'ten yeniden dışa aktar (" + p + ")")
    # yüklemenin yarattığı boş SOL / SAG malzemeleri materyal()'de bizimkilerle değişir ve silinir
    YUKLEME_MALZEMELERI[:] = [m.name for m in bpy.data.materials if m not in eski_mat]
    return ob


def materyal_kur(ad, taraf):
    # taraf "SOL": sol sayfanın dokuları; "SAG": sağ sayfanınki (sağ dosya adı boşsa sol doku aynalanır: u -> 1 - u);
    # "UST_SOL" / "UST_SAG": üst / alt yüzler, renk, malzeme ve kazıma üst sayfalardan (dosyaları varsa), kabartma ve ışık yan sayfadan
    ust = taraf.startswith("UST_")
    taraf = taraf[-3:]
    var = lambda a: bool(a) and os.path.exists(yol(a))
    skin_sol, skin_sag = (SKIN_UST_SOL if ust and var(SKIN_UST_SOL) else SKIN_SOL), (SKIN_UST_SAG if ust and var(SKIN_UST_SAG) else SKIN_SAG)
    mtl_sol, mtl_sag = (MTL_UST_SOL if ust and var(MTL_UST_SOL) else MTL_SOL), (MTL_UST_SAG if ust and var(MTL_UST_SAG) else MTL_SAG)
    kaz_sol, kaz_sag = (KAZIMA_UST_SOL if ust and var(KAZIMA_UST_SOL) else KAZIMA_SOL), (KAZIMA_UST_SAG if ust and var(KAZIMA_UST_SAG) else KAZIMA_SAG)
    mat = bpy.data.materials.get(ad) or bpy.data.materials.new(ad)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True   # Blender 5'te her zaman açık (ayarlamak uyarı verir)
    nt = mat.node_tree
    nt.nodes.clear()
    N, L = nt.nodes, nt.links

    def node(tip, x, y, **kw):
        n = N.new(tip)
        n.location = (x, y)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    # modelin UV'leri (Iris'in yazdığı, sayfa uzayında); aynalı hali tek dokulu kullanım için
    tc = node("ShaderNodeTexCoord", -1400, 0)
    sp = node("ShaderNodeSeparateXYZ", -1200, -200)
    L.new(tc.outputs["UV"], sp.inputs[0])
    ters = node("ShaderNodeMath", -1000, -150, operation="SUBTRACT")
    ters.inputs[0].default_value = 1.0
    L.new(sp.outputs["X"], ters.inputs[1])
    ayna = node("ShaderNodeCombineXYZ", -800, -200)
    L.new(ters.outputs[0], ayna.inputs[0]); L.new(sp.outputs["Y"], ayna.inputs[1])

    def doku(sol_ad, sag_ad, x, y, renkli=True):
        if taraf == "SOL" or sag_ad:
            img, uv = resim(sol_ad if taraf == "SOL" else sag_ad, renkli), tc.outputs["UV"]
        else:
            img, uv = resim(sol_ad, renkli), ayna.outputs[0]   # tek doku: sağda da aynı (aynalı) görünür
        t = node("ShaderNodeTexImage", x, y, image=img, extension="EXTEND", interpolation="Cubic")
        L.new(uv, t.inputs[0])
        return t.outputs["Color"]

    bsdf = node("ShaderNodeBsdfPrincipled", 200, 200)
    outn = node("ShaderNodeOutputMaterial", 550, 200)
    L.new(bsdf.outputs[0], outn.inputs[0])
    L.new(doku(skin_sol, skin_sag, -500, 500), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = PURUZLULUK
    bsdf.inputs["Metallic"].default_value = METALIKLIK
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = VERNIK
        bsdf.inputs["Coat Roughness"].default_value = 0.08

    if MTL_SOL:
        rgb = node("ShaderNodeSeparateColor", -150, -150)
        L.new(doku(mtl_sol, mtl_sag, -500, -150, False), rgb.inputs[0])
        L.new(rgb.outputs[0], bsdf.inputs["Metallic"])
        L.new(rgb.outputs[1], bsdf.inputs["Roughness"])
        if "Coat Weight" in bsdf.inputs:
            L.new(rgb.outputs[2], bsdf.inputs["Coat Weight"])
    kazima = None
    if KAZIMA_SOL:
        kazima = node("ShaderNodeNormalMap", -150, -350)
        kazima.inputs["Strength"].default_value = KAZIMA_GUCU
        renk = doku(kaz_sol, kaz_sag, -500, -1200, False)
        if taraf == "SAG" and not kaz_sag:
            # tek doku aynalı okununca duvarların yönü de döner: kırmızı kanal ters çevrilir
            ay, bir, te = node("ShaderNodeSeparateColor", -420, -1350), node("ShaderNodeCombineColor", -180, -1350), node("ShaderNodeMath", -300, -1350, operation="SUBTRACT")
            te.inputs[0].default_value = 1.0
            L.new(renk, ay.inputs[0]); L.new(ay.outputs[0], te.inputs[1]); L.new(te.outputs[0], bir.inputs[0]); L.new(ay.outputs[1], bir.inputs[1]); L.new(ay.outputs[2], bir.inputs[2])
            renk = bir.outputs[0]
        L.new(renk, kazima.inputs["Color"])
        L.new(kazima.outputs[0], bsdf.inputs["Normal"])
        if "Coat Normal" in bsdf.inputs:
            L.new(kazima.outputs[0], bsdf.inputs["Coat Normal"])   # vernik de oyuğu izler
    if YUKSEKLIK_SOL:
        bump = node("ShaderNodeBump", -150, -500)
        bump.inputs["Strength"].default_value = KABARTMA
        bump.inputs["Distance"].default_value = 0.012
        L.new(doku(YUKSEKLIK_SOL, YUKSEKLIK_SAG, -500, -500, False), bump.inputs["Height"])
        if kazima is not None:
            L.new(kazima.outputs[0], bump.inputs["Normal"])
        L.new(bump.outputs[0], bsdf.inputs["Normal"])
    if EMISYON_SOL:
        L.new(doku(EMISYON_SOL, EMISYON_SAG, -500, -850), bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = EMISYON_GUCU
    return mat


def cam_kur(m):
    # dürbünün mercekleri: boyanmaz, koyu ve parlak cam
    m.use_nodes = True
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b is None:
        return
    b.inputs["Base Color"].default_value = (0.003, 0.006, 0.014, 1)
    b.inputs["Metallic"].default_value = 0
    b.inputs["Roughness"].default_value = 0.05


def materyal(ob):
    # her malzeme yuvası adına göre (SOL / SAG, varsa UST_SOL / UST_SAG) kendi tarafının malzemesini alır
    var = set(taraf_adi(m) for m in ob.data.materials)
    mats = {t: materyal_kur(MATERYAL_ADI + "_" + t, t) for t in TARAFLAR + tuple(u for u in UST_TARAFLAR if u in var)}
    for i, m in enumerate(list(ob.data.materials)):
        t = taraf_adi(m)
        if t:
            ob.data.materials[i] = mats[t]
        elif m is not None and m.name.split(".")[0] == "CAM":
            cam_kur(m)
    # yüklemenin yarattığı, artık kullanılmayan boş SOL / SAG malzemeleri silinir
    for ad in YUKLEME_MALZEMELERI:
        m = bpy.data.materials.get(ad)
        if m is not None and m.users == 0 and m not in mats.values():
            bpy.data.materials.remove(m)
    YUKLEME_MALZEMELERI.clear()
    return mats


def kameralar(ob):
    bpy.context.view_layer.update()  # yeni döndürülen nesnenin konumu hesaplansın
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (lo + hi) / 2
    boy = max(hi.y - lo.y, hi.z - lo.z)

    def kam(ad, loc, rot=None, hedef=None, orto=None, lens=50):
        cam = bpy.data.objects.get(ad)
        if cam is None:
            cam = bpy.data.objects.new(ad, bpy.data.cameras.new(ad))
            bpy.context.scene.collection.objects.link(cam)
        cam.location = loc
        if orto:
            cam.data.type = "ORTHO"
            cam.data.ortho_scale = orto
        else:
            cam.data.type = "PERSP"
            cam.data.lens = lens
        cam.data.clip_start, cam.data.clip_end = 0.05, 1000
        if hedef is not None:
            cam.rotation_euler = (Vector(hedef) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        else:
            cam.rotation_euler = rot
        return cam

    o = ob.location
    k = boy / 53.7  # kamera uzaklıkları AWP'ye göre ölçülmüştü; silahın boyuna göre ölçekle
    return {
        "sol": kam("KAM_Sol", (hi.x + 40 * k, c.y, c.z), rot=(math.pi / 2, 0, math.pi / 2), orto=boy * 1.04),
        "sag": kam("KAM_Sag", (lo.x - 40 * k, c.y, c.z), rot=(math.pi / 2, 0, -math.pi / 2), orto=boy * 1.04),
        "uc_ceyrek": kam("KAM_3_4", (c.x + 64 * k, c.y - 18 * k, c.z + 17 * k), hedef=(c.x, c.y - 3.0 * k, c.z - 0.8 * k), lens=45),
        "fps": kam("KAM_FPS", (o.x + 6.2 * k, o.y + 7.0 * k, o.z + 6.8 * k), hedef=(o.x - 2.0 * k, o.y - 40 * k, o.z + 3.4 * k), lens=24),
    }


def onizleme(cams):
    sc = bpy.context.scene
    for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = e
            break
        except TypeError:
            pass
    alan = next((a for w in bpy.context.window_manager.windows for a in w.screen.areas if a.type == "VIEW_3D"), None)
    if alan is None or bpy.app.background:
        print("3D görünüm yok (ya da Blender arka planda çalışıyor), önizleme atlandı")
        return
    win = next(w for w in bpy.context.window_manager.windows if alan in w.screen.areas[:])
    reg = next(r for r in alan.regions if r.type == "WINDOW")
    sp = alan.spaces[0]
    sh = sp.shading
    eski = (sh.type, sc.camera, sp.camera, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath,
            sc.render.film_transparent, sp.region_3d.view_perspective, sp.overlay.show_overlays)
    os.makedirs(os.path.join(klasor(), "onizleme"), exist_ok=True)
    sh.type = "MATERIAL"
    sc.render.film_transparent = True   # arka plan şeffaf kaydedilir
    sp.overlay.show_overlays = False    # ızgara, kamera çizgileri, seçim konturu resme girmesin
    try:
        for ad, cam in cams.items():
            sc.camera = cam
            sp.camera = cam
            yan = ad in ("sol", "sag")
            sc.render.resolution_x = ONIZLEME_GENISLIK
            sc.render.resolution_y = int(ONIZLEME_GENISLIK * (YAN_ORAN if yan else 0.5625))
            sc.render.filepath = os.path.join(klasor(), "onizleme", ad + ".png")
            sp.region_3d.view_perspective = "CAMERA"
            bpy.context.view_layer.update()
            with bpy.context.temp_override(window=win, area=alan, region=reg):
                bpy.ops.render.opengl(write_still=True)
    finally:
        (sh.type, sc.camera, sp.camera, sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath,
         sc.render.film_transparent, sp.region_3d.view_perspective, sp.overlay.show_overlays) = eski
    print("Önizlemeler:", os.path.join(klasor(), "onizleme"))


def calistir():
    ob = model()
    materyal(ob)
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type == "VIEW_3D":
                a.spaces[0].shading.type = "MATERIAL"
    if KAMERALARI_KUR:
        cams = kameralar(ob)
        if ONIZLEME_KAYDET:
            onizleme(cams)
    print("__GUN_NAME__ skin uygulandı:", SKIN_SOL, "/", SKIN_SAG or "(sol aynalandı)")


if __name__ == "__main__":
    calistir()
