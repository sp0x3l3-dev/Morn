public class Smoke{
 public static void main(String[] args)throws Exception{
 var cl=new net.fabricmc.loader.impl.launch.knot.Knot(net.fabricmc.api.EnvType.CLIENT).init(new String[0]);
 for(String name:new String[]{"io.github.kosmx.emotes.main.EmoteHolder","net.minecraft.client.renderer.texture.SkinTextureDownloader","net.minecraft.client.multiplayer.PlayerInfo","net.minecraft.client.gui.Gui","net.minecraft.client.model.player.PlayerModel","net.minecraft.client.renderer.entity.EntityRenderer","net.minecraft.client.gui.components.PlayerTabOverlay"}){
 var clazz=Class.forName(name,false,cl);var methods=java.util.Arrays.stream(clazz.getDeclaredMethods()).map(m->m.getName()).filter(n->n.contains("morn$")).toList();System.out.println(name+" "+methods); if(methods.isEmpty())throw new AssertionError(name);
 }
 var main=Class.forName("app.morn.client.Presence",true,cl);main.getMethod("onInitialize").invoke(main.getConstructor().newInstance());
 var entry=Class.forName("app.morn.client.Morn",true,cl);entry.getMethod("onInitializeClient").invoke(entry.getConstructor().newInstance());
 var catalog=Class.forName("app.morn.client.Catalog",true,cl);
 for(String field:new String[]{"ALL","ITEMS"}){
    var f=catalog.getDeclaredField(field);f.setAccessible(true);
    int count=java.lang.reflect.Array.getLength(f.get(null));
    System.out.println(field+"="+count); if(count!=(field.equals("ALL")?176:40))throw new AssertionError();
 }
 var taggedType=Class.forName("net.minecraft.network.chat.Component",true,cl);
 var tag=catalog.getMethod("tagged",taggedType);
 Object first=tag.invoke(null,taggedType.getMethod("literal",String.class).invoke(null,"TestPlayer"));
 Object second=tag.invoke(null,first);
 if(second!=first || !taggedType.getMethod("getString").invoke(first).equals("\ue982 TestPlayer"))throw new AssertionError("tag");
 System.out.println("initialized and tagged");
 }
}
