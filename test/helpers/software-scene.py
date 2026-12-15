# Scène de test autonome, sans dépendance de jeu.
import bpy, math
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 8
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 960, 600, 100
sc.world = bpy.data.worlds.new("Studio")
sc.world.color = (.08,.11,.21)

def material(name, color, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color,1)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color,1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = .35
    if glow:
        b.inputs['Emission Color'].default_value = (*color,1)
        b.inputs['Emission Strength'].default_value = glow
    return m

steel = material("Acier",(.105,.14,.19),.8)
dark = material("Basalte",(.019,.024,.044),.45)
rubber = material("Pneumatique",(.012,.017,.024))
ivory = material("Céramique",(.77,.85,.92),.45)
glass = material("Vitre",(.01,.12,.17),.65)
cyan = material("Balisage",(.02,.85,1),.25,4)
amber = material("Ambre",(1,.23,.025),.2,1.3)
yellow = material("Ocre",(1,.36,.025),.35)
road = material("Sol",(.05,.07,.11),.25)

def finish(n,m,b):
    ob=bpy.context.object
    ob.name=n
    ob.data.materials.append(m)
    if b:
        bevel=ob.modifiers.new('Bords','BEVEL')
        bevel.width=b
        bevel.segments=3
        ob.modifiers.new('Normales','WEIGHTED_NORMAL')
    return ob

def box(n,x,y,z,w,d,h,m,b=.03,angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
    ob=bpy.context.object
    ob.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    ob.rotation_euler.y=angle
    return finish(n,m,b)

def disc(x,y,z,r,d,m):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=r,depth=d,location=(x,y,z),rotation=(math.pi/2,0,0))
    return finish('Moyeu',m,.025)

box('Plateforme',0,0,-.17,200,200,.3,road)
for y in [-2.7,2.7]:
    box('Ligne',0,y,0,35,.055,.01,yellow,0)
    for i in range(-10,11):
        box('Repère',i,y*1.08,0,.4,.035,.01,ivory,0)
box('Châssis',0,0,1.13,8,2.65,.78,dark,.16)
box('Blindage',0,0,1.6,8.35,3.38,.42,steel,.1)
for s in [-1,1]:
    box('Bandeau',0,1.69*s,1.66,8,.08,.095,cyan)
    for x in [-2.67,.67,2.74]:
        disc(x,1.49*s,1,1,.81,rubber)
        for i in range(24):
            a=math.tau*i/24
            box('Crampon',x+.985*math.sin(a),1.49*s,1+.985*math.cos(a),.18,.79,.07,dark,.015,a)
        for r,y,m in [(.74,1.89,steel),(.6,1.92,dark),(.47,1.96,yellow),(.36,2,steel),(.16,2.04,dark)]:
            disc(x,y*s,1,r,.09,m)
        for i in range(8):
            a=math.tau*i/8
            disc(x+.27*math.sin(a),2.055*s,1+.27*math.cos(a),.033,.055,ivory)
        box('Garde-boue',x,s*1.56,2.09,2.23,.84,.19,ivory,.065)
    box('Marchepied',-1,s*1.69,.99,.96,.48,1.2,steel,.085)
    for z in [.63,.97,1.31]:
        box('Marche',-1,s*1.93,z,.85,.14,.11,yellow)
box('Cabine',-2.85,0,2.35,2.4,3.19,1.03,ivory,.16)
box('Verrière',-2.72,0,3.19,2.18,3,.99,glass,.16)
box('Toit',-2.65,0,3.75,2.45,3.23,.2,ivory,.09)
box('Calandre',-4.047,0,2.32,.16,2.85,.56,dark,.06)
for s in [-1,1]:
    box('Montant',-3.63,1.45*s,3.21,.17,.18,1.11,dark,.035,.23)
    box('Optique',-4.15,1.09*s,2.37,.11,.58,.21,cyan)
    box('Antibrouillard',-4.21,1.23*s,1.59,.07,.49,.12,amber)
    box('Capteur',-3.49,s*1.75,3.24,.32,.24,.3,steel)
    box('Réservoir',-1.3,1*s,2.51,.64,1,1.64,yellow,.07)
    for z in [2.28,2.54,2.8]:
        box('Ouïe',-1.29,1.52*s,z,.46,.12,.085,dark)
for y in [-.55,-.33,-.11,.11,.33,.55]:
    box('Grille',-4.14,y,2.34,.04,.075,.36,steel)
box('Pare-chocs',-4.15,0,1.11,.37,2.84,.5,steel,.09)
box('Fond de benne',1.64,0,2.22,5.25,3.48,.27,steel)
for x in [-.94,4.2]:
    box('Hayon',x,0,3.08,.22,3.45,1.83,steel,.08)
for s in [-1,1]:
    box('Benne',1.63,1.69*s,3.09,5.27,.24,1.74,ivory,.07)
    box('Longeron',1.63,1.72*s,3.98,5.57,.34,.23,dark,.045)
    box('Liseré',1.63,1.89*s,3.94,5.3,.03,.05,cyan,.01)
    for i in range(6):
        x=-.6+i*.887
        box('Renfort',x,1.84*s,3.07,.2,.2,1.68,steel,.035,-.19)
        box('Balise',x,1.965*s,3.12,.09,.06,.37,amber,.015,-.19)
box('Casquette',-1.86,0,4.05,2.17,3.64,.27,yellow,.07)
box('Phare',-2.96,0,4.05,.08,2.65,.1,cyan)

def aim(o):
    o.rotation_euler=(Vector((0,0,1.86))-o.location).to_track_quat('-Z','Y').to_euler()
for pos,color,power in [((-6,-6,9),(.82,.93,1),2400),((4,4,8),(.2,.6,1),3400),((-5,6,6),(1,.58,.26),2100),((4,-3,7),(.7,.82,1),1200)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    lamp=bpy.context.object
    lamp.data.energy=power
    lamp.data.shape='DISK'
    lamp.data.size=6
    lamp.data.color=color
    aim(lamp)
bpy.ops.object.camera_add(location=(-11,-15,8.4))
sc.camera=bpy.context.object
sc.camera.data.type='ORTHO'
sc.camera.data.ortho_scale=11.6
aim(sc.camera)
