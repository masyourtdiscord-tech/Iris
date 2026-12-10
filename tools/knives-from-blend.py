# Exports every CS2 knife in cs2_bicaklar.blend as a posed, centred OBJ in inches for tools/make-templates.mjs.
#   blender -b cs2_bicaklar.blend --python tools/knives-from-blend.py -- <OUT folder>
#   node tools/make-templates.mjs <OUT folder>
# Knives are turned 180 deg about Z so the spine is up and the tip points to +Z (like a muzzle).
import bpy, os
from mathutils import Vector
import sys
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(bpy.data.filepath), "obj_inch"); os.makedirs(OUT, exist_ok=True)
S = 39.3701  # metres -> inches (Valve units, same scale as the gun OBJs)
dg = bpy.context.evaluated_depsgraph_get()
for o in bpy.data.objects:
    if o.type != "MESH" or not o.name.startswith("weapon_knife_"): continue
    ev = o.evaluated_get(dg); me = ev.to_mesh(); M = o.matrix_world; R = M.to_3x3().inverted().transposed()
    P = [M @ v.co for v in me.vertices]
    mn = Vector([min(p[i] for p in P) for i in range(3)]); mx = Vector([max(p[i] for p in P) for i in range(3)]); c = (mn + mx) / 2
    key = o.name.split(".")[0]
    lines = ["# %s from cs2_bicaklar.blend, centred, inches, turned 180 deg about Z (spine up)" % key]
    lines += ["v %.5f %.5f %.5f" % (-(p - c).x * S, -(p - c).y * S, (p - c).z * S) for p in P]  # 180 deg about Z: spine up
    nidx = []
    for poly in me.polygons:
        ids = []
        for li in poly.loop_indices:
            n = (R @ me.corner_normals[li].vector).normalized(); lines.append("vn %.4f %.4f %.4f" % (-n.x, -n.y, n.z)); ids.append(len(nidx) + len(ids) + 1)
        nidx += ids
        lines.append("f " + " ".join("%d//%d" % (me.loops[li].vertex_index + 1, ids[k]) for k, li in enumerate(poly.loop_indices)))
    open(os.path.join(OUT, key + ".obj"), "w").write("\n".join(lines) + "\n")
    print("EXP", key, len(me.polygons), [round(x * S, 2) for x in (mx - mn)])
    ev.to_mesh_clear()
