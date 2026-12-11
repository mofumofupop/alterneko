# prepare.py の .blend から、VRM 1.0 と 3 つの VRMA を書き出す (Issue #49)。VRM Add-on for Blender が要る。
# 使い方: blender --background <test-v1.blend> --python export_vrm.py -- <出力のフォルダ>
# 手順の全体は docs/task-force-A/test-vrm-conversion.md にある。
import bpy, sys, os
from mathutils import Quaternion

out_dir = sys.argv[sys.argv.index("--") + 1]
arm = bpy.data.objects["Armature"]
ext = arm.data.vrm_addon_extension
ext.spec_version = "1.0"
vrm1 = ext.vrm1

# humanoid のボーンを自動で割り当てる (VRoid と同じ J_Bip_* の名前なので、名前で当たる)
bpy.context.view_layer.objects.active = arm
bpy.ops.vrm.assign_vrm1_humanoid_human_bones_automatically(armature_object_name=arm.name)
hb = vrm1.humanoid.human_bones
# 目のボーンはメッシュにウェイトがなく、回しても見た目が変わらない。割り当てると視線が効くように見えてしまうので外す。
hb.left_eye.node.bone_name = ""
hb.right_eye.node.bone_name = ""
for name, b in hb.human_bone_name_to_human_bone().items():
    print("HUMANBONE", name.value, b.node.bone_name or "-")

# メタ情報。ライセンスまわりは A 担当が決めるまでの、いちばん狭い仮の値。
m = vrm1.meta
m.vrm_name = "Alterneko test v1"
m.version = "test-v1"
while len(m.authors):
    m.authors.remove(0)
m.authors.add().value = "もふもふすてっぷ"
m.copyright_information = "Copyright (c) 2026 もふもふすてっぷ"
m.avatar_permission = "onlyAuthor"
m.commercial_usage = "personalNonProfit"
m.credit_notation = "required"
m.allow_redistribution = False
m.modification = "prohibited"

# マテリアルは Unlit (KHR_materials_unlit) にする。
# Tripo の basecolor には陰影が焼き込まれていて、MToon だと three.js の照明で肌が暗く沈んだため。
# glTF の書き出しは、Background シェーダーが出力につながったマテリアルを Unlit として書き出す。
for mat in bpy.data.objects["Body"].data.materials:
    nt = mat.node_tree
    tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    for n in list(nt.nodes):
        if n not in (tex, out):
            nt.nodes.remove(n)
    bg = nt.nodes.new("ShaderNodeBackground")
    nt.links.new(tex.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

# 基本の姿勢で書き出す
def rest():
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
rest()
r = bpy.ops.export_scene.vrm(filepath=os.path.join(out_dir, "test-v1.vrm"), armature_object_name=arm.name)
print("EXPORT_VRM", r)

sc = bpy.context.scene
for act in ("idle", "wave", "bow"):
    a = bpy.data.actions[act]
    arm.animation_data.action = a
    sc.frame_start, sc.frame_end = int(a.frame_range[0]), int(a.frame_range[1])
    r = bpy.ops.export_scene.vrma(filepath=os.path.join(out_dir, f"{act}.vrma"), armature_object_name=arm.name)
    print("EXPORT_VRMA", act, r, sc.frame_start, sc.frame_end)
rest()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "test-v1-vrm.blend"))
