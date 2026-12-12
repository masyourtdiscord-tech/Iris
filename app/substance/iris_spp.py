# -*- coding: utf-8 -*-
"""Iris -> Adobe Substance 3D Painter (.spp)

Builds a layered Painter project from an Iris "Substance Painter" export folder and saves it as an .spp next to it.
.spp is Adobe's own closed format: only Painter can write it, so Iris hands Painter everything (the model with its UVs,
every Iris layer as its own texture + mask, the material maps) and this script assembles the project inside Painter.

Use (Painter 8 or newer, no project open):
  1) Python menu > Plugins Folder: copy this file there.  2) Python menu > Reload Plugins Folder, then tick this plugin.
  3) File menu > "Iris: build .spp".  The project is created, its layers are added and it is saved in the export folder.
It can also be run straight from Painter's Python console: exec(open(r"<this file>", encoding="utf-8").read())
"""
import json
import os

PKG = r"__PKG__"
MANIFEST = "iris_manifest.json"

import substance_painter.event as spe
import substance_painter.layerstack as spl
import substance_painter.logging as splog
import substance_painter.project as spp
import substance_painter.resource as spr
import substance_painter.textureset as spt

_state = {}
_ui = []


def _pkg():
    here = globals().get("__file__")
    for d in (PKG, os.path.dirname(os.path.abspath(here)) if here else ""):
        if d and os.path.isfile(os.path.join(d, MANIFEST)):
            return d
    return None


def _msg(text, error=False):
    try:
        (splog.error if error else splog.info)("Iris: " + text)
    except Exception:
        print("Iris: " + text)
    try:
        try:
            from PySide6 import QtWidgets
        except ImportError:
            from PySide2 import QtWidgets
        box = QtWidgets.QMessageBox.warning if error else QtWidgets.QMessageBox.information
        box(None, "Iris", text)
    except Exception:
        pass


def build():
    d = _pkg()
    if not d:
        _msg("iris_manifest.json bulunamadi / not found:\n" + PKG, True)
        return
    if spp.is_open():
        _msg("Once acik projeyi kapat (File > Close), sonra tekrar dene.\nClose the open project first (File > Close), then try again.", True)
        return
    with open(os.path.join(d, MANIFEST), encoding="utf-8") as f:
        man = json.load(f)
    _state.clear()
    _state.update(dir=d, man=man)
    spe.DISPATCHER.connect(spe.ProjectEditionEntered, _on_ready)
    try:
        settings = spp.Settings(default_texture_resolution=int(man["resolution"]), normal_map_format=spp.NormalMapFormat.OpenGL)
    except Exception:
        settings = spp.Settings()
    try:
        spp.create(mesh_file_path=os.path.join(d, man["mesh"]), settings=settings)
    except Exception as e:
        _disconnect()
        _msg("Proje olusturulamadi / could not create the project: " + str(e), True)


def _disconnect():
    try:
        spe.DISPATCHER.disconnect(spe.ProjectEditionEntered, _on_ready)
    except Exception:
        pass


def _call(warn, what, fn, *args):
    """runs fn(*args); True when it worked, else the error goes into warn and the answer is False"""
    try:
        fn(*args)
        return True
    except Exception as e:
        warn.append("%s: %s" % (what, e))
        return False


def _on_ready(_event=None):
    _disconnect()
    if not _state:
        return
    d, man = _state["dir"], _state["man"]
    _state.clear()
    warn = []
    CT = spt.ChannelType
    try:
        stack = spt.get_active_stack()
        top = lambda: spl.InsertPosition.from_textureset_stack(stack)
        cache = {}

        def res(rel):
            if rel not in cache:
                cache[rel] = spr.import_project_resource(os.path.join(d, rel), spr.Usage.TEXTURE).identifier()
            return cache[rel]

        def blend(node, name):
            mode = getattr(spl.BlendingMode, name or "Normal", None)
            if mode is None:
                warn.append("blend mode %s -> Normal" % name)
                return
            if not _call([], "blend", node.set_blending_mode, mode, CT.BaseColor):
                _call(warn, "blend " + name, node.set_blending_mode, mode)

        with spl.ScopedModification("Iris"):
            # 1) the material of the whole skin (Iris keeps metal / roughness / relief per layer; Painter gets the finished maps)
            #    (no base colour here: the colour comes only from the layers above, so hiding one of them in Painter really hides it)
            m = man["material"]
            base = spl.insert_fill(top())
            base.set_name(m["name"])
            chans = {CT.Metallic, CT.Roughness, CT.Normal}
            if m.get("emissive"):
                def emissive():
                    if not stack.has_channel(CT.Emissive):
                        stack.add_channel(CT.Emissive, spt.ChannelFormat.sRGB8)
                    chans.add(CT.Emissive)
                _call(warn, "Emissive channel", emissive)
            _call(warn, "material channels", setattr, base, "active_channels", set(chans))
            for ch, rel in (("Metallic", m["metal"]), ("Roughness", m["rough"]), ("Normal", m["normal"]), ("Emissive", m.get("emissive"))):
                if rel and getattr(CT, ch) in chans:
                    _call(warn, ch, lambda c=ch, r=rel: base.set_source(getattr(CT, c), res(r)))
            # 2) every Iris layer: a fill layer that only paints colour, with the layer's coverage as its mask
            for grp in man["groups"]:
                g = spl.insert_group(top())
                g.set_name(grp["name"])
                for ly in grp["layers"]:
                    f = spl.insert_fill(spl.InsertPosition.inside_node(g, spl.NodeStack.Substack))
                    f.set_name(ly["name"])
                    _call(warn, ly["name"] + " channels", setattr, f, "active_channels", {CT.BaseColor})
                    f.set_source(CT.BaseColor, res(ly["color"]))

                    def mask(node=f, rel=ly["mask"]):
                        node.add_mask(spl.MaskBackground.Black)
                        mf = spl.insert_fill(spl.InsertPosition.inside_node(node, spl.NodeStack.Mask))
                        mf.set_source(None, res(rel))
                    _call(warn, ly["name"] + " mask", mask)
                    if ly.get("opacity", 1) < 1:
                        if not _call([], "opacity", f.set_opacity, float(ly["opacity"]), CT.BaseColor):
                            _call(warn, ly["name"] + " opacity", f.set_opacity, float(ly["opacity"]))
                    if ly.get("blend", "Normal") != "Normal":
                        blend(f, ly["blend"])
                    if not ly.get("visible", True):
                        _call(warn, ly["name"] + " visible", f.set_visible, False)
        out = os.path.join(d, man["spp"])
        spp.save_as(out)
        text = "Hazir / done:\n" + out
        if warn:
            text += "\n\nUyarilar / warnings:\n" + "\n".join(warn[:12])
        _msg(text)
    except Exception as e:
        _msg("Katmanlar eklenemedi / could not add the layers: " + str(e) + ("\n" + "\n".join(warn[:8]) if warn else ""), True)


def start_plugin():
    try:
        import substance_painter.ui as spu
        try:
            from PySide6 import QtGui
        except ImportError:
            from PySide2 import QtWidgets as QtGui
        act = QtGui.QAction("Iris: build .spp (__NAME__)")
        act.triggered.connect(build)
        spu.add_action(spu.ApplicationMenu.File, act)
        _ui.append(act)
    except Exception as e:
        _msg("Menu eklenemedi, dogrudan calisiyor / no menu, running now (%s)" % e)
        build()


def close_plugin():
    try:
        import substance_painter.ui as spu
        for a in _ui:
            spu.delete_ui_element(a)
    except Exception:
        pass
    del _ui[:]


if __name__ == "__main__":
    build()
