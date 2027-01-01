public class Smoke{
 private static void requireWrapper(ClassLoader cl, String type, String mod, String hook) throws Exception {
   var names=java.util.Arrays.stream(Class.forName(type,false,cl).getDeclaredMethods())
     .map(java.lang.reflect.Method::getName).filter(n->n.contains("$"+mod+"$")).toList();
   if(names.stream().noneMatch(n->n.endsWith("$"+hook)))
     throw new AssertionError("Missing "+mod+" "+hook+" on "+type+" among "+names);
   System.out.println("Verified "+mod+" "+hook+" on "+type);
 }
 public static void main(String[] args)throws Exception{
 var hud=java.util.Arrays.asList(args).contains("26.1")?"net.minecraft.client.gui.Gui":"net.minecraft.client.gui.Hud";
 var cl=new net.fabricmc.loader.impl.launch.knot.Knot(net.fabricmc.api.EnvType.CLIENT).init(new String[0]);
 for(String name:new String[]{"net.minecraft.client.renderer.entity.layers.CapeLayer","net.minecraft.client.renderer.entity.layers.WingsLayer","net.minecraft.client.renderer.SkyRenderer","net.minecraft.world.level.biome.Biome","net.minecraft.client.multiplayer.PlayerInfo","net.minecraft.client.renderer.entity.EntityRenderer","net.minecraft.client.gui.components.PlayerTabOverlay"}){
 var clazz=Class.forName(name,false,cl);var methods=java.util.Arrays.stream(clazz.getDeclaredMethods()).map(m->m.getName()).filter(n->n.contains("morn$")).toList();System.out.println(name+" "+methods); if(methods.isEmpty())throw new AssertionError(name);
 }
 for(String name:new String[]{hud,"net.minecraft.client.gui.components.AbstractButton"}){
   var type=Class.forName(name,false,cl);
   if(java.util.Arrays.stream(type.getDeclaredMethods()).anyMatch(m->m.getName().contains("morn$"))
     || java.util.Arrays.stream(type.getDeclaredFields()).anyMatch(f->f.getName().contains("morn$")))
     throw new AssertionError("Unexpected Morn UI hook on "+name);
   System.out.println("No Morn hooks or fields on "+name);
 }
 var mods=java.util.Arrays.asList(args);
 if(mods.contains("zoomify") || mods.contains("dynamic_fps"))
   requireWrapper(cl,hud,"fabric-rendering-v1","wrapHotbar");
 if(mods.contains("zoomify"))
   requireWrapper(cl,hud,"zoomify","preventHudRender");
 if(mods.contains("dynamic_fps"))
   requireWrapper(cl,"net.minecraft.client.Minecraft","dynamic_fps_common","renderFrame");
 var main=Class.forName("app.morn.client.Presence",true,cl);main.getMethod("onInitialize").invoke(main.getConstructor().newInstance());
 // Fabric calls this after allocating Minecraft but before loading options. No rendering device needed.
 var mc=Class.forName("net.minecraft.client.Minecraft",true,cl);
 var singleton=mc.getDeclaredField("instance");singleton.setAccessible(true);
 var u=Class.forName("sun.misc.Unsafe");var uf=u.getDeclaredField("theUnsafe");uf.setAccessible(true);
 singleton.set(null,u.getMethod("allocateInstance",Class.class).invoke(uf.get(null),mc));
 var entry=Class.forName("app.morn.client.Morn",true,cl);entry.getMethod("onInitializeClient").invoke(entry.getConstructor().newInstance());
 var catalog=Class.forName("app.morn.client.Catalog",true,cl);
 for(String field:new String[]{"ITEMS"}){
    var f=catalog.getDeclaredField(field);f.setAccessible(true);
    int count=java.lang.reflect.Array.getLength(f.get(null));
    System.out.println(field+"="+count); if(count!=90)throw new AssertionError();
 }
 // Resolve stable keys on the receiving client. Unknown live assets are skipped,
 // and two cloaks cannot be layered by a malformed remote update.
 var outfits=Class.forName("app.morn.client.Outfits",true,cl);
 var decode=outfits.getDeclaredMethod("decode",java.util.UUID.class,String.class);
 decode.setAccessible(true);
 var id=java.util.UUID.randomUUID();
 var fit=decode.invoke(null,id,"b36,b3,ff13ad04-d275-562d-9831-416b09745f2b");
 var gear=fit.getClass().getDeclaredMethod("gear");gear.setAccessible(true);
 var encode=outfits.getDeclaredMethod("encode",java.util.UUID.class,fit.getClass());
 encode.setAccessible(true);
 if(!"b36,b3".equals(encode.invoke(null,id,fit)))throw new AssertionError("public outfit round trip");
 for(String invalid:new String[]{"b0,b1","b37",id.toString(),""})
   if(((int[])gear.invoke(decode.invoke(null,id,invalid))).length!=0)throw new AssertionError(invalid);
 var taggedType=Class.forName("net.minecraft.network.chat.Component",true,cl);
 var tag=catalog.getMethod("tagged",taggedType);
 Object first=tag.invoke(null,taggedType.getMethod("literal",String.class).invoke(null,"TestPlayer"));
 Object second=tag.invoke(null,first);
 if(second!=first || !taggedType.getMethod("getString").invoke(first).equals("\ue982 TestPlayer"))throw new AssertionError("tag");
 System.out.println("initialized and tagged");
 }
}

