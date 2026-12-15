"""Passerelle AI Manager. À charger depuis l'éditeur de texte de Blender.
Les opérations s'exécutent sur le thread principal, sans serveur réseau.
"""
import bpy
import hashlib
import json
import math
import os
import struct
import time
from pathlib import Path

mail = Path(AI_MANAGER_MAIL)
versions = Path(AI_MANAGER_VERSIONS)
start_scene = bpy.context.scene
start_path = bpy.data.filepath
running = True


def send(data):
    tmp = mail / "tmp-out"
    tmp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    os.replace(tmp, mail / "result.json")


def xyz(vector):
    return [round(float(v), 5) if math.isfinite(v) else 0 for v in vector]


def inspect():
    scene = bpy.context.scene
    objects = list(scene.objects)
    return dict(scene=scene.name, file=bpy.path.basename(bpy.data.filepath),
                version=bpy.app.version_string, count=len(objects),
                camera=scene.camera.name if scene.camera else None,
                modified=bpy.data.is_dirty,
                objects=[dict(name=obj.name, kind=obj.type, position=xyz(obj.location),
                              scale=xyz(obj.scale), dimensions=xyz(obj.dimensions),rotation=xyz([math.degrees(v) for v in obj.rotation_euler]),
                              material=obj.active_material.name if obj.active_material else None,
                              vertices=len(obj.data.vertices) if obj.type == 'MESH' else None)
                         for obj in objects[:100]])


def save(path):
    if path.exists() or 'FINISHED' not in bpy.ops.wm.save_as_mainfile(filepath=str(path), copy=True, compress=True):
        raise RuntimeError("Échec de l’enregistrement de la version")


def apply(job):
    if bpy.context.scene != start_scene or bpy.data.filepath != start_path:
        raise RuntimeError("La scène active a changé. Reconnectez Blender Studio.")
    action = job['action']
    stamp = job['id']
    if len(stamp) != 36 or any(c not in "abcdef0123456789-" for c in stamp):
        raise ValueError("Identifiant invalide")
    if action == 'inspect':
        return {}
    if action == 'save':
        save(versions / (stamp + '.blend'))
        return dict(model=stamp+'.blend')
    if action in ('create', 'update'):
        if bpy.context.mode != 'OBJECT':
            raise RuntimeError("Revenez en mode Objet dans Blender.")
        name = job['name']
        obj = start_scene.objects.get(name)
        if action == 'create' and bpy.data.objects.get(name):
            raise ValueError("Ce nom est déjà utilisé.")
        if action == 'update' and (not obj or obj.library):
            raise ValueError("Objet absent ou lié en lecture seule.")
        if action == 'update' and 'color' in job and obj.type != 'MESH':
            raise ValueError("Choisissez un maillage pour le matériau.")
        save(versions / (stamp + '.blend'))
        if action == 'create':
            make = dict(cube=bpy.ops.mesh.primitive_cube_add, sphere=bpy.ops.mesh.primitive_uv_sphere_add,
                        cylinder=bpy.ops.mesh.primitive_cylinder_add, plane=bpy.ops.mesh.primitive_plane_add)
            if 'FINISHED' not in make[job['shape']](location=job.get('position', [0, 0, 0])):
                raise RuntimeError("Impossible de créer cet objet.")
            obj = bpy.context.object
            obj.name = name
        if 'position' in job:
            obj.location = job['position']
        if 'scale' in job:
            obj.scale = job['scale']
        if 'rotation' in job:
            obj.rotation_mode = 'XYZ'
            obj.rotation_euler = tuple(math.radians(v) for v in job['rotation'])
        if 'color' in job:
            rgb = bytes.fromhex(job['color'][1:])
            rgba = [(v/255.0)**2.2 for v in rgb] + [1.0]
            mat = bpy.data.materials.new(name='Studio · '+name)
            mat.diffuse_color = rgba
            mat.use_nodes = True
            for node in mat.node_tree.nodes:
                if node.type == 'BSDF_PRINCIPLED':
                    node.inputs['Base Color'].default_value = rgba
            if obj.data.users > 1:
                obj.data = obj.data.copy()
            if obj.data.materials:
                obj.data.materials[obj.active_material_index] = mat
            else:
                obj.data.materials.append(mat)
        bpy.context.view_layer.update()
        return dict(backup=stamp+'.blend', object=obj.name)
    if action == 'render':
        scene = start_scene
        if not scene.camera:
            raise ValueError("Ajoutez une caméra active pour obtenir un aperçu.")
        r = scene.render
        props = ['resolution_x', 'resolution_y', 'resolution_percentage', 'filepath', 'engine', 'use_compositing', 'use_sequencer']
        keep = {key: getattr(r,key) for key in props}
        fmt = r.image_settings.file_format
        color = r.image_settings.color_mode
        path = versions / (stamp+'.png')
        try:
            r.filepath = str(path)
            r.use_compositing = False
            r.use_sequencer = False
            r.resolution_x, r.resolution_y, r.resolution_percentage = 960, 600, 100
            r.image_settings.file_format = 'PNG'
            r.image_settings.color_mode = 'RGB'
            r.engine = 'BLENDER_WORKBENCH'
            if 'FINISHED' not in bpy.ops.render.render(write_still=True) or not path.is_file():
                raise RuntimeError("Échec du rendu")
        finally:
            for key, value in keep.items():
                setattr(r,key,value)
            r.image_settings.file_format = fmt
            r.image_settings.color_mode = color
        return dict(image=path.name)
    if action == 'export':
        path = versions / (stamp+'.glb')
        if 'FINISHED' not in bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', check_existing=False):
            raise RuntimeError("Exporteur glTF indisponible")
        with path.open('rb') as f:
            magic, version, length = struct.unpack('<4sII', f.read(12))
        if magic != b'glTF' or version != 2 or length != path.stat().st_size:
            raise ValueError("En-tête GLB invalide")
        return dict(export=path.name, bytes=length)
    raise ValueError("Action non reconnue")


def tick():
    if not (mail / "alive").exists() or time.time()-(mail / "alive").stat().st_mtime > 45:
        return None
    request = mail / 'request.json'
    if request.exists():
        os.replace(request, mail / 'working.json')
        job = json.loads((mail / 'working.json').read_text(encoding="utf-8"))
        try:
            extra = apply(job)
            send(dict(id=job['id'], ok=True, **extra, **inspect()))
        except Exception as exc:
            send(dict(id=job.get('id'), ok=False, error=type(exc).__name__+" · "+str(exc)[:450]))
    return .18


# Un identifiant de session ne peut être chargé qu'une seule fois.
with (mail / "connected").open('x', encoding="utf-8") as connected:
    # Cette empreinte reste sur le PC. Aucune adresse de fichier n'est transmise aux agents.
    identity = os.path.normcase(os.path.abspath(start_path)) + '\0' + start_scene.name if start_path else ''
    json.dump(dict(pid=os.getpid(), scene=hashlib.sha256(identity.encode('utf-8')).hexdigest() if identity else None,
                   label=(bpy.path.basename(start_path) if start_path else 'Sans fichier') + ' · ' + start_scene.name), connected)
send(dict(id='hello', ok=True, **inspect()))
if bpy.app.background:
    while tick() is not None:
        time.sleep(.15)
else:
    bpy.app.timers.register(tick, first_interval=.2)
