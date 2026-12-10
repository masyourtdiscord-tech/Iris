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
EMISYON_SOL = "isima_SOL.png"     # ışık saçan yerler (siyah = ışık yok, renk = o renkte parlar)
EMISYON_SAG = "isima_SAG.png"
EMISYON_GUCU = 3.0                # parlama gücü
PURUZLULUK = 0.35                # 0 = ayna gibi parlak, 1 = tam mat
METALIKLIK = 0.0                  # 0 = boya / plastik / seramik, 1 = çıplak metal
VERNIK = 0.15                     # üstteki şeffaf vernik katı (0 = yok, 1 = cam gibi)
KABARTMA = 0.4                    # yükseklik haritasının gücü
MODEL_OBJ = "__MODEL__"           # klasördeki model (dışa aktarımla birlikte gelir)
NESNE_ADI = "__ID___Skin"
MATERYAL_ADI = "__ID___Skin_Mat"
KAMERALARI_KUR = True
ONIZLEME_KAYDET = True            # onizleme/ klasörüne sol, sag, 3/4 ve FPS görüntüsü
ONIZLEME_GENISLIK = 1920
# =================================================================

# Model ile doku arasındaki eşleme (değiştirme): nesne uzayında Z namlu ekseni, Y yukarı.
U_Z = __U_Z__   # Z bu aralıkta -> doku x 0..1 (namlu ucu solda)
V_Y = __V_Y__   # Y bu aralıkta -> doku y 0..1 (alttan üste)
YAN_ORAN = __ASPECT__   # yan görünüş önizlemesinin yükseklik / genişlik oranı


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


def model():
    ob = bpy.data.objects.get(NESNE_ADI)
    if ob:
        return ob
    p = yol(MODEL_OBJ)
    if not os.path.exists(p):
        raise FileNotFoundError("Model bulunamadı: " + p)
    once = set(bpy.data.objects)
    # eksen çevirmeden yükle (mesh dosyadaki gibi kalsın, eşleme buna göre), sonra nesneyi dik çevir
    bpy.ops.wm.obj_import(filepath=p, forward_axis="Y", up_axis="Z")
    yeni = [o for o in bpy.data.objects if o not in once and o.type == "MESH"]
    ob = max(yeni, key=lambda o: len(o.data.vertices))
    ob.name = NESNE_ADI
    ob.location = (0, 0, 0)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    for o in yeni:
        if o is not ob:
            bpy.data.objects.remove(o)
    return ob


def materyal(ob):
    mat = bpy.data.materials.get(MATERYAL_ADI) or bpy.data.materials.new(MATERYAL_ADI)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    N, L = nt.nodes, nt.links

    def node(tip, x, y, **kw):
        n = N.new(tip)
        n.location = (x, y)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    tc = node("ShaderNodeTexCoord", -1600, 0)
    sp = node("ShaderNodeSeparateXYZ", -1400, 100)
    L.new(tc.outputs["Object"], sp.inputs[0])
    mu = node("ShaderNodeMapRange", -1200, 250, clamp=False)
    mu.inputs[1].default_value, mu.inputs[2].default_value = U_Z
    L.new(sp.outputs["Z"], mu.inputs[0])
    mv = node("ShaderNodeMapRange", -1200, -50, clamp=False)
    mv.inputs[1].default_value, mv.inputs[2].default_value = V_Y
    L.new(sp.outputs["Y"], mv.inputs[0])
    # sağ taraf: şablon sağdan görünüş çizildiği için x ters çevrilir
    ters = node("ShaderNodeMath", -1000, 350, operation="SUBTRACT")
    ters.inputs[0].default_value = 1.0
    L.new(mu.outputs[0], ters.inputs[1])
    uvL = node("ShaderNodeCombineXYZ", -800, 200)
    L.new(mu.outputs[0], uvL.inputs[0]); L.new(mv.outputs[0], uvL.inputs[1])
    uvR = node("ShaderNodeCombineXYZ", -800, -200)
    L.new(ters.outputs[0], uvR.inputs[0]); L.new(mv.outputs[0], uvR.inputs[1])
    # hangi taraf: nesne uzayında normal.x > 0 ise sol
    sn = node("ShaderNodeSeparateXYZ", -1400, -400)
    L.new(tc.outputs["Normal"], sn.inputs[0])
    taraf = node("ShaderNodeMapRange", -1200, -400)
    taraf.inputs[1].default_value, taraf.inputs[2].default_value = -0.04, 0.04
    L.new(sn.outputs["X"], taraf.inputs[0])

    def doku(img, uv, x, y, renkli=True):
        t = node("ShaderNodeTexImage", x, y, image=img, extension="EXTEND", interpolation="Cubic")
        L.new(uv.outputs[0], t.inputs[0])
        return t

    def karistir(a, b, x, y):  # taraf = 1 -> a (sol), 0 -> b (sağ)
        m = node("ShaderNodeMix", x, y, data_type="RGBA")
        L.new(taraf.outputs[0], m.inputs["Factor"])
        L.new(b, m.inputs[6]); L.new(a, m.inputs[7])
        return m.outputs[2]

    imL = resim(SKIN_SOL)
    imR = resim(SKIN_SAG) if SKIN_SAG else imL
    tL = doku(imL, uvL, -500, 500)
    tR = doku(imR, uvR if SKIN_SAG else uvL, -500, 200)  # tek doku: sağda da aynı (aynalı) görünür
    renk = karistir(tL.outputs["Color"], tR.outputs["Color"], -150, 400)

    bsdf = node("ShaderNodeBsdfPrincipled", 200, 200)
    outn = node("ShaderNodeOutputMaterial", 550, 200)
    L.new(bsdf.outputs[0], outn.inputs[0])
    L.new(renk, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = PURUZLULUK
    bsdf.inputs["Metallic"].default_value = METALIKLIK
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = VERNIK
        bsdf.inputs["Coat Roughness"].default_value = 0.08

    if MTL_SOL:
        mL = doku(resim(MTL_SOL, False), uvL, -500, -150)
        mR = doku(resim(MTL_SAG or MTL_SOL, False), uvR if MTL_SAG else uvL, -500, -450)
        mm = karistir(mL.outputs["Color"], mR.outputs["Color"], -150, -250)
        rgb = node("ShaderNodeSeparateColor", 0, -250)
        L.new(mm, rgb.inputs[0])
        L.new(rgb.outputs[0], bsdf.inputs["Metallic"])
        L.new(rgb.outputs[1], bsdf.inputs["Roughness"])
        if "Coat Weight" in bsdf.inputs:
            L.new(rgb.outputs[2], bsdf.inputs["Coat Weight"])
    if YUKSEKLIK_SOL:
        hL = doku(resim(YUKSEKLIK_SOL, False), uvL, -500, -750)
        hR = doku(resim(YUKSEKLIK_SAG or YUKSEKLIK_SOL, False), uvR if YUKSEKLIK_SAG else uvL, -500, -1050)
        hm = karistir(hL.outputs["Color"], hR.outputs["Color"], -150, -850)
        bump = node("ShaderNodeBump", 0, -850)
        bump.inputs["Strength"].default_value = KABARTMA
        bump.inputs["Distance"].default_value = 0.012
        L.new(hm, bump.inputs["Height"])
        L.new(bump.outputs[0], bsdf.inputs["Normal"])
    if EMISYON_SOL:
        eL = doku(resim(EMISYON_SOL), uvL, -500, -1350)
        eR = doku(resim(EMISYON_SAG or EMISYON_SOL), uvR if EMISYON_SAG else uvL, -500, -1650)
        L.new(karistir(eL.outputs["Color"], eR.outputs["Color"], -150, -1450), bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = EMISYON_GUCU

    ob.data.materials.clear()
    ob.data.materials.append(mat)
    return mat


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
