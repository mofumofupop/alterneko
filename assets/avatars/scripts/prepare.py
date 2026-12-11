# Tripo の FBX を読み込み、VRM にする前の .blend を作る (Issue #49)。
# ウェイトを直し、idle、wave、bow の 3 つのアクションを付ける。VRM Add-on は要らない。
# 使い方: blender --background --factory-startup --python prepare.py -- <in.fbx> <out.blend>
# 手順の全体は docs/task-force-A/test-vrm-conversion.md にある。
import bpy, sys, math
from mathutils import Quaternion, Vector
from mathutils.geometry import intersect_point_line

fbx, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.data.objects if o.type == "MESH")
arm.name = arm.data.name = "Armature"
mesh.name = mesh.data.name = "Body"

# テクスチャは basecolor だけを 1024px にして使う。metallic、roughness、normal は捨てる。
mat = mesh.data.materials[0]
mat.name = "Body"
base = bpy.data.images["alterneko_demo_basecolor"]
base.scale(1024, 1024)
base.pack()
nt = mat.node_tree
for n in list(nt.nodes):
    if n.type == "TEX_IMAGE" and n.image is not base:
        nt.nodes.remove(n)
for n in list(nt.nodes):
    if n.type not in ("TEX_IMAGE", "BSDF_PRINCIPLED", "OUTPUT_MATERIAL"):
        nt.nodes.remove(n)
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 0.8
for img in list(bpy.data.images):
    if img is not base:
        bpy.data.images.remove(img)

# ---- ウェイトの修正 ----
# Tripo の自動リグは、腕から離れた髪やパーカーの裾にも腕のウェイトを付けている (最大で 0.45 m 離れた頂点)。
# このままだと腕を下ろしたり振ったりすると髪が引きずられて破れる。
# 腕のボーンの線分から NEAR m より離れた頂点は、腕のウェイトを高さに応じた胴のボーンへ移す。NEAR〜FAR は線形に移す。
NEAR, FAR = 0.05, 0.08
ARM_KEYS = ("Shoulder", "UpperArm", "LowerArm", "Hand", "Thumb", "Index", "Middle", "Ring", "Little")
arm_bones = [b for b in arm.data.bones if any(k in b.name for k in ARM_KEYS)]
segs = [(b.head_local, b.tail_local) for b in arm_bones]
arm_names = {b.name for b in arm_bones}

def dist_to_arm(p):
    best = 1e9
    for a, b in segs:
        _, t = intersect_point_line(p, a, b)
        best = min(best, (p - a.lerp(b, max(0.0, min(1.0, t)))).length)
    return best

def torso_for(z):
    for name in ("J_Bip_C_UpperChest", "J_Bip_C_Chest", "J_Bip_C_Spine"):
        if z >= arm.data.bones[name].head_local.z:
            return name
    return "J_Bip_C_Hips"

vg_name = {g.index: g.name for g in mesh.vertex_groups}
moved = 0
for v in mesh.data.vertices:
    arm_w = [(g, vg_name[g.group]) for g in v.groups if vg_name[g.group] in arm_names and g.weight > 0]
    if not arm_w:
        continue
    d = dist_to_arm(v.co)
    k = 0.0 if d <= NEAR else min(1.0, (d - NEAR) / (FAR - NEAR))
    if k == 0.0:
        continue
    total = 0.0
    for g, name in arm_w:
        delta = g.weight * k
        mesh.vertex_groups[name].add([v.index], g.weight - delta, "REPLACE")
        total += delta
    target = torso_for(v.co.z)
    if target not in mesh.vertex_groups:
        mesh.vertex_groups.new(name=target)
    mesh.vertex_groups[target].add([v.index], total, "ADD")
    moved += 1
print("WEIGHT_FIX moved", moved)

# ---- アニメーション ----
# 回転は「アーマチュアの空間の軸で、基本の姿勢からの回転」で書き、ボーンのローカルの軸に直す。
# アーマチュアの空間: +Z が上、-Y が正面、+X が猫の左。
FPS = 30
scene = bpy.context.scene
scene.render.fps = FPS

def rot(axis, deg):
    return Quaternion(Vector(axis), math.radians(deg))

def to_local(bone, q):
    m = bone.matrix_local.to_3x3().to_quaternion()
    return m.inverted() @ q @ m

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)

def base_pose():
    # 腕を下ろして立つ。idle、wave、bow の最初と最後の姿勢。
    return {
        "J_Bip_L_UpperArm": rot(Y, 66),
        "J_Bip_R_UpperArm": rot(Y, -66),
        "J_Bip_L_LowerArm": rot(Z, 8),
        "J_Bip_R_LowerArm": rot(Z, -8),
    }

def compose(*poses):
    # 同じボーンの回転は、前のポーズのあとに後ろのポーズを掛ける
    out = {}
    for p in poses:
        for k, q in p.items():
            out[k] = out[k] @ q if k in out else q
    return out

def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

def idle_at(f, length):
    t = f / length
    breath = math.sin(2 * math.pi * 2 * t)        # 2 回呼吸する
    sway = math.sin(2 * math.pi * t)              # 1 回重心が動く
    return compose(base_pose(), {
        "J_Bip_C_UpperChest": rot(X, -1.2 * breath),
        "J_Bip_L_Shoulder": rot(Y, -1.5 * breath),
        "J_Bip_R_Shoulder": rot(Y, 1.5 * breath),
        "J_Bip_C_Hips": rot(Y, 1.5 * sway),
        "J_Bip_C_Spine": rot(Y, -1.0 * sway),
        "J_Bip_C_Neck": rot(Y, -0.5 * sway),
        "J_Bip_L_UpperLeg": rot(Y, -1.5 * sway),
        "J_Bip_R_UpperLeg": rot(Y, -1.5 * sway),
    })

def wave_at(f, length):
    # 右手を上げ、前腕を左右に 2 回半振って下ろす。
    up = smooth(f / 15) if f < 40 else 1.0
    if f >= 55:
        up = 1.0 - smooth((f - 55) / 15)
    swing = math.sin(2 * math.pi * (f - 15) / 16) if 15 <= f <= 55 else 0.0
    swing *= min(1.0, (f - 15) / 4) if f >= 15 else 0.0
    p = base_pose()
    p["J_Bip_R_UpperArm"] = rot(Y, -66 + (66 + 25) * up)          # 下ろした腕を肩より少し上へ
    p["J_Bip_R_LowerArm"] = rot(Y, 55 * up + 15 * swing) @ rot(Z, -8 * (1 - up))
    p["J_Bip_R_Hand"] = rot(Y, 8 * swing * up)
    p["J_Bip_C_Head"] = rot(Y, -4 * up)                             # 振る手のほうへ少し首をかしげる
    p["J_Bip_C_UpperChest"] = rot(Y, 2 * up)
    return p

def bow_at(f, length):
    d = smooth(f / 18) if f < 36 else 1.0 - smooth((f - 36) / 20)
    return compose(base_pose(), {
        "J_Bip_C_Spine": rot(X, 4 * d),
        "J_Bip_C_Chest": rot(X, 4 * d),
        "J_Bip_C_UpperChest": rot(X, 2 * d),
        "J_Bip_C_Neck": rot(X, 6 * d),
        "J_Bip_C_Head": rot(X, 4 * d),
    })

# (名前, 長さのフレーム数, ポーズの関数, キーを打つ間隔)。最後のフレームにも必ずキーを打つ。
ANIMS = [("idle", 120, idle_at, 4), ("wave", 75, wave_at, 1), ("bow", 60, bow_at, 2)]

bones_used = set()
for _, length, fn, _ in ANIMS:
    for f in range(length + 1):
        bones_used |= set(fn(f, length))

arm.animation_data_create()
for name, length, fn, step in ANIMS:
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    act.frame_range = (0, length)
    act.use_frame_range = True
    arm.animation_data.action = act
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    for f in list(range(0, length, step)) + [length]:
        pose = fn(f, length)
        for bn in bones_used:
            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = to_local(arm.data.bones[bn], pose.get(bn, Quaternion()))
            pb.keyframe_insert("rotation_quaternion", frame=f)

arm.animation_data.action = bpy.data.actions["idle"]
scene.frame_start, scene.frame_end = 0, 120
bpy.ops.wm.save_as_mainfile(filepath=out)
print("SAVED", out, "tris", sum(len(p.vertices) - 2 for p in mesh.data.polygons))
