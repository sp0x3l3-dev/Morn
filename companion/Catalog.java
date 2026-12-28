package app.morn.client;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.network.chat.*;
import net.minecraft.resources.Identifier;

public final class Catalog {
    record Item(String name,String group,String slot,String bone,float[][] boxes) {}
    // Preserve legacy slots for users who switch back to 0.9.14. No actions read these slots.
    record Fit(int[] wheel,int[] gear,UUID[] pins,boolean banner) {
        Fit(int[] wheel,int[] gear){this(wheel,gear,null,false);}
        Fit { if(pins==null)pins=new UUID[8]; }
        static Fit initial(){return new Fit(new int[]{0,1,2,3,4,5,96,88},new int[0]);}
        boolean valid(){
            if(pins.length!=8 || wheel==null || wheel.length!=8 || gear==null || gear.length>9)return false;
            Set<String> used=new HashSet<>();
            for(int n:gear)if(n<0 || n==BANNER || n>=ITEMS.length || !used.add(ITEMS[n].slot()))return false;
            return true;
        }
        boolean has(int n){for(int a:gear)if(a==n)return true;return false;}
        Fit dressed(){
            if(!Morn.creator){
                for(int n:gear)if(!owned(n))return new Fit(wheel,Arrays.stream(gear).filter(Catalog::owned).toArray(),pins,false);
                return this;
            }
            if(!banner)return this;
            int[] shown=Arrays.stream(gear).filter(i->!ITEMS[i].slot().equals("back")).toArray();
            int len=shown.length;
            shown=Arrays.copyOf(shown,len+1);shown[len]=BANNER;
            return new Fit(wheel,shown,pins,true);
        }
        Fit toggle(int n){
            if(!owned(n))return this;
            if(n==BANNER)return Morn.creator?new Fit(wheel,gear,pins,!banner):this;
            if(Morn.creator&&banner&&ITEMS[n].slot().equals("back")){
                Fit normal=new Fit(wheel,gear,pins,false);
                return normal.has(n)?normal:normal.toggle(n);
            }
            int[] next=Arrays.stream(gear).filter(i->!ITEMS[i].slot().equals(ITEMS[n].slot())).toArray();
            if(!has(n)){next=Arrays.copyOf(next,next.length+1);next[next.length-1]=n;}
            return new Fit(wheel,next,pins,banner);
        }
    }
    private static <T> T read(String path,Class<T> cls){
        try(var in=Morn.resource(path)){return Morn.JSON.fromJson(in,cls);}
        catch(IOException e){throw new UncheckedIOException(e);}
    }
    static final Item[] ITEMS=read("locker.json",Item[].class);
    static final int BANNER=37, SHOP=38, SHOP_END=42;
    static boolean owned(int n){
        if(n<0 || n>=ITEMS.length)return false;
        return n<BANNER || n>=SHOP_END || Morn.creator || (n>=SHOP && n<SHOP_END && Morn.wallet!=null && (Morn.wallet.shopUnlocks & (1<<(n-SHOP)))!=0);
    }
    static final Identifier BADGE=Identifier.fromNamespaceAndPath("morn","textures/badge.png");
    static final Identifier FONT=Identifier.fromNamespaceAndPath("morn","badge");
    static final Identifier[] PRINTS=new Identifier[18];
    static Fit fit=Fit.initial();
    static int selection=-1;
    static {
        for(int i=0;i<PRINTS.length;i++)PRINTS[i]=Identifier.fromNamespaceAndPath("morn","textures/cloth"+i+".png");
    }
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
    static final Fit EMPTY=Fit.initial();
    static Fit visible(){
        if(Morn.wallet!=null && Morn.wallet.hideCosmetics && selection<0)return EMPTY;
        Fit worn=fit.dressed();
        if(selection<0||worn.has(selection))return worn;
        return fit.toggle(selection).dressed();
    }
    static boolean cloak(){
        for(int i:visible().gear)if(ITEMS[i].group.equals("Cloaks"))return true;
        return false;
    }
}
