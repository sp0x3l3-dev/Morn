package app.morn.client;

import com.zigythebird.playeranimcore.animation.Animation;
import com.zigythebird.playeranimcore.loading.PlayerAnimatorLoader;
import io.github.kosmx.emotes.main.EmoteHolder;
import io.github.kosmx.emotes.main.mixinFunctions.IPlayerEntity;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.network.chat.*;
import net.minecraft.resources.Identifier;

public final class Catalog {
    record Routine(String name,String group,String slug,String prop,int[][] poses) {
        float[] sample(float ticks) {
            float t=Math.max(0,ticks)%poses[poses.length-1][0];
            int i=1;
            while(i<poses.length-1 && poses[i][0]<=t)i++;
            int[] a=poses[i-1],b=poses[i];
            float q=(t-a[0])/(b[0]-a[0]);
            q=q<.5f?2*q*q:1-2*(1-q)*(1-q);
            float[] result=new float[a.length];
            for(int j=0;j<a.length;j++) result[j]=a[j]+(b[j]-a[j])*q;
            return result;
        }
    }
    record Item(String name,String group,String slot,String bone,float[][] boxes) {}
    record Fit(int[] wheel,int[] gear) {
        static Fit initial(){return new Fit(new int[]{0,1,2,3,4,5,96,88},new int[0]);}
        boolean valid(){
            if(wheel==null || wheel.length!=8 || gear==null || gear.length>6)return false;
            for(int n:wheel)if(n<0||n>=ALL.length)return false;
            Set<String> used=new HashSet<>();
            for(int n:gear)if(n<0 || n>=WEAR || !used.add(ITEMS[n].slot()))return false;
            return true;
        }
        boolean has(int n){for(int a:gear)if(a==n)return true;return false;}
        Fit toggle(int n){
            int[] next=Arrays.stream(gear).filter(i->!ITEMS[i].slot().equals(ITEMS[n].slot())).toArray();
            if(!has(n)){next=Arrays.copyOf(next,next.length+1);next[next.length-1]=n;}
            return new Fit(wheel,next);
        }
    }
    private static <T> T read(String path,Class<T> cls){
        try(var in=Morn.resource(path)){return Morn.JSON.fromJson(in,cls);}
        catch(IOException e){throw new UncheckedIOException(e);}
    }
    static final Routine[] ALL=read("dances.json",Routine[].class);
    static final Item[] ITEMS=read("locker.json",Item[].class);
    static final int WEAR=ITEMS.length-2;
    static final String[] GROUPS={"Favourites","Classics","Dance","Gestures","Celebrate","Action","Instruments"};
    static final Identifier BADGE=Identifier.fromNamespaceAndPath("morn","textures/badge.png");
    static final Identifier FONT=Identifier.fromNamespaceAndPath("morn","badge");
    static final Identifier[] PRINTS=new Identifier[16];
    static final Map<UUID,Integer> BY_ID=new HashMap<>();
    static Fit fit=Fit.initial();
    static int selection=-1;
    static int demo=-1;
    static long since;
    static {
        for(int i=0;i<16;i++)PRINTS[i]=Identifier.fromNamespaceAndPath("morn","textures/cloth"+i+".png");
        for(int i=0;i<ALL.length;i++) BY_ID.put(id(i),i);
        for(int i=0;i<10;i++)BY_ID.put(UUID.fromString(Morn.PREFIX+"%04x".formatted(i)),i<8?i:104+i-8);
    }
    static UUID id(int index){return UUID.fromString("6711aa47-ddd3-48b8-8358-927f58bc%04x".formatted(index));}
    public static Component display(UUID id,Component name){
        return Badges.display(id,name);
    }
    public static Component tagged(Component name) {
        if(name==null||name.getString().startsWith("\ue982"))return name;
        var icon=Component.literal("\ue982").withStyle(s->s.withFont(new FontDescription.Resource(FONT))
            .withColor(0xffffff).withBold(false).withItalic(false).withShadowColor(0));
        return Component.empty().append(icon).append(" ").append(name);
    }
    private static Path file(){
        return FabricLoader.getInstance().getConfigDir().resolve("morn/studio.json");
    }
    static void load(){
        if(!Files.isRegularFile(file(),LinkOption.NOFOLLOW_LINKS))return;
        try {
            if(Files.size(file())>4096)throw new IOException();
            Fit data=Morn.JSON.fromJson(Files.readString(file()),Fit.class);
            if(!data.valid())throw new IOException();
            fit=data;
        }catch(IOException|RuntimeException e){Morn.notice="Could not read this instance's locker.";}
    }
    static boolean commit(Fit next){
        if(!next.valid())return false;
        try{
            Path parent=file().getParent();
            if(Files.isSymbolicLink(parent))throw new IOException();
            Files.createDirectories(parent);
            Path tmp=Files.createTempFile(parent,"studio",".tmp");
            try{
                Files.writeString(tmp,Morn.JSON.toJson(next));
                Files.move(tmp,file(),StandardCopyOption.REPLACE_EXISTING);
            }finally{Files.deleteIfExists(tmp);}
            fit=next;selection=-1;Morn.notice="";
            return true;
        }catch(IOException e){Morn.notice="Couldn't save the locker.";return false;}
    }
    static Fit visible(){return selection<0||fit.has(selection)?fit:fit.toggle(selection);}
    static boolean cloak(){
        for(int i:visible().gear)if(ITEMS[i].group.equals("Cloaks"))return true;
        return false;
    }
    static boolean play(int n){
        try {
            var holder=EmoteHolder.getEmoteFromUuid(id(n));
            if(holder==null){
                try(var input=Morn.resource("dance/"+n+".json")){
                    Animation a=PlayerAnimatorLoader.GSON.fromJson(input,Animation.class);
                    holder=EmoteHolder.addEmoteToList(a,null);
                }
            }
            if(holder!=null && holder.playEmote())return true;
        }catch(IOException|RuntimeException e){Morn.notice="Unable to load this emote.";return false;}
        Morn.notice="Emotecraft isn't ready yet.";
        return false;
    }
    record Frame(int n,float[] values) {}
    static Frame motion(AvatarRenderState state){
        if(state.isInvisible||state.isSpectator||state.skin==null)return null;
        var mc=Minecraft.getInstance();
        if(mc.level==null || mc.player==null)return null;
        if(demo>=0 && state.id==mc.player.getId() && mc.gui.screen() instanceof Wardrobe)
            return new Frame(demo,ALL[demo].sample((System.nanoTime()-since)/50000000f));
        if(!(mc.level.getEntity(state.id) instanceof IPlayerEntity who) || !who.isPlayingEmote())return null;
        var ctrl=who.emotecraft$getEmote();
        if(ctrl==null)return null;
        var anim=ctrl.getCurrentAnimationInstance();
        Integer n=anim==null?null:BY_ID.get(anim.uuid());
        return n==null?null:new Frame(n,ALL[n].sample(ctrl.getAnimationTicks()));
    }
}
