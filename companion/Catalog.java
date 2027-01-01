package app.morn.client;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.network.chat.*;
import net.minecraft.resources.Identifier;

public final class Catalog {
    record Item(String name,String group,String slot,String bone,float[][] boxes,String customId,boolean creatorCape,boolean moonGlow,boolean remoteOnly) {}
    // Preserve legacy slots for users who switch back to 0.9.14. No actions read these slots.
    record Fit(int[] wheel,int[] gear,UUID[] pins,boolean banner) {
        Fit(int[] wheel,int[] gear){this(wheel,gear,null,false);}
        Fit { if(pins==null)pins=new UUID[8]; }
        static Fit initial(){return new Fit(new int[]{0,1,2,3,4,5,96,88},new int[0]);}
        boolean valid(){
            if(pins.length!=8 || wheel==null || wheel.length!=8 || gear==null || gear.length>9)return false;
            Set<String> used=new HashSet<>();
            for(int n:gear)if(n<0 || n==BANNER || n>=ITEMS.length || !retained(n) || !used.add(ITEMS[n].slot()))return false;
            return true;
        }
        boolean has(int n){for(int a:gear)if(a==n)return true;return false;}
        Fit dressed(){
            int[] kept=Arrays.stream(gear).filter(Catalog::owned).toArray();
            if(kept.length!=gear.length)return new Fit(wheel,kept,pins,banner).dressed();
            if(!Morn.creator)return this;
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
    static final int BANNER=37;
    static boolean isCat(Item item){return "vidav-cat".equals(item.customId());}
    static boolean headPet(Item item){
        return isCat(item) || ("headPet".equals(item.slot()) && item.customId()!=null
            && item.customId().startsWith("pet-"));
    }
    static Identifier petThumb(Item item){
        return isCat(item) ? CAT_THUMB : Identifier.fromNamespaceAndPath("morn","textures/"+item.customId()+".png");
    }
    static boolean catVisible(){
        for(int i:visible().gear())if(headPet(ITEMS[i]))return true;
        return false;
    }
    static boolean shop(Item item){return "Outfits".equals(item.group()) && item.customId()!=null;}
    static boolean retained(int n){
        return wearable(n) && !ITEMS[n].remoteOnly();
    }
    static boolean wearable(int n){
        return n>=0 && n<ITEMS.length && ("Cloaks".equals(ITEMS[n].group()) || n==36 || headPet(ITEMS[n]) || shop(ITEMS[n]));
    }
    static boolean owned(int n){
        return retained(n) && (n!=BANNER || Morn.creator);
    }
    static final Identifier CAT_THUMB=Identifier.fromNamespaceAndPath("morn","textures/vidav-cat.png");
    static final Identifier VIDAV_MOON=Identifier.fromNamespaceAndPath("morn","textures/vidavafk-moon.png");
    static int moonAlpha(){
        return CapeMotion.moonAlpha(WorldTime.dayTicks(),System.nanoTime(),Morn.wallet!=null&&Morn.wallet.instantMotion);
    }
    static final Identifier BADGE=Identifier.fromNamespaceAndPath("morn","textures/badge.png");
    static final Identifier FONT=Identifier.fromNamespaceAndPath("morn","badge");
    // Each staged item can add at most one print after the 18 base textures.
    static final Identifier[] PRINTS=new Identifier[18+ITEMS.length];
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
    // These entries exist only in the temporary JAR for the current account.
    // Persist the custom cloak UUID separately from shared per-instance gear indices.
    private static Path customFile(){
        String value=System.getProperty("morn.customCloakSelection","");
        if(value.isEmpty())return null;
        Path path=Path.of(value).toAbsolutePath().normalize();
        String player=net.minecraft.client.Minecraft.getInstance().getUser().getProfileId().toString();
        return path.getFileName().toString().equals("selected.txt") && path.getParent()!=null &&
            path.getParent().getFileName().toString().equals(player) ? path:null;
    }
    private static void loadCustom() throws IOException {
        Path path=customFile();
        if(path==null)return;
        if(Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS))loadCape(path);
        Path outfit=path.resolveSibling("shop.txt");
        if(Files.isRegularFile(outfit,LinkOption.NOFOLLOW_LINKS) && Files.size(outfit)<=64){
            String key=Files.readString(outfit).trim();
            for(int i=0;i<ITEMS.length;i++)if(shop(ITEMS[i]) && key.equals(ITEMS[i].customId())){
                fit=fit.toggle(i);break;
            }
        }
        Path pet=path.resolveSibling("cat.txt");
        if(Files.isRegularFile(pet,LinkOption.NOFOLLOW_LINKS) && Files.size(pet)==1 && Files.readString(pet).equals("1")){
            for(int i=0;i<ITEMS.length;i++)if(isCat(ITEMS[i])){fit=fit.toggle(i);return;}
        }
        Path extra=path.resolveSibling("live-pet.txt");
        if(Files.isRegularFile(extra,LinkOption.NOFOLLOW_LINKS) && Files.size(extra)<=64){
            String key="pet-"+Files.readString(extra).trim();
            for(int i=0;i<ITEMS.length;i++)if(headPet(ITEMS[i]) && key.equals(ITEMS[i].customId())){
                fit=fit.toggle(i);break;
            }
        }
    }
    private static void loadCape(Path path) throws IOException {
        if(Files.size(path)>64)throw new IOException();
        String id=Files.readString(path).trim();
        for(int i=0;i<ITEMS.length;i++)if(owned(i) && "Cloaks".equals(ITEMS[i].group()) && id.equals(ITEMS[i].customId())){
            int chosen=i;
            int[] gear=Arrays.stream(fit.gear()).filter(n->!ITEMS[n].slot().equals("back")).toArray();
            gear=Arrays.copyOf(gear,gear.length+1);gear[gear.length-1]=chosen;
            fit=new Fit(fit.wheel(),gear,fit.pins(),false);
            return;
        }
    }
    static void load(){
        try {
            if(Files.isRegularFile(file(),LinkOption.NOFOLLOW_LINKS)){
                if(Files.size(file())>4096)throw new IOException();
                Fit data=Morn.JSON.fromJson(Files.readString(file()),Fit.class);
                if(data==null||data.gear()==null)throw new IOException();
                int[] builtIn=Arrays.stream(data.gear()).filter(Catalog::retained)
                    .filter(n->n!=BANNER && ITEMS[n].customId()==null).toArray();
                Fit migrated=new Fit(data.wheel(),builtIn,data.pins(),data.banner());
                if(!migrated.valid())throw new IOException();
                fit=migrated;
            }
            loadCustom();
        }catch(IOException|RuntimeException e){Morn.notice="Could not read this instance's locker.";}
    }
    private static void write(Path path,String data)throws IOException{
        Path parent=path.getParent();
        if(Files.isSymbolicLink(parent)||Files.isSymbolicLink(path))throw new IOException();
        Files.createDirectories(parent);
        Path tmp=Files.createTempFile(parent,"studio",".tmp");
        try{
            Files.writeString(tmp,data);
            Files.move(tmp,path,StandardCopyOption.REPLACE_EXISTING);
        }finally{Files.deleteIfExists(tmp);}
    }
    static boolean commit(Fit next){
        if(!next.valid())return false;
        try{
            String id="";
            boolean cat=false;
            String livePet="",outfit="";
            for(int n:next.gear()){
                if(isCat(ITEMS[n]))cat=true;
                else if(shop(ITEMS[n]))outfit=ITEMS[n].customId();
                else if(headPet(ITEMS[n]))livePet=ITEMS[n].customId().substring(4);
                else if(ITEMS[n].customId()!=null)id=ITEMS[n].customId();
            }
            int[] builtIn=Arrays.stream(next.gear()).filter(n->ITEMS[n].customId()==null).toArray();
            Fit stored=new Fit(next.wheel(),builtIn,next.pins(),next.banner());
            Path path=customFile();
            if((cat||!outfit.isEmpty()||!livePet.isEmpty()||!id.isEmpty())&&path==null)throw new IOException();
            write(file(),Morn.JSON.toJson(stored));
            if(path!=null){
                write(path,id);
                if(Arrays.stream(ITEMS).anyMatch(Catalog::shop))write(path.resolveSibling("shop.txt"),outfit);
                if(Arrays.stream(ITEMS).anyMatch(Catalog::headPet)){
                    write(path.resolveSibling("live-pet.txt"),livePet);
                    write(path.resolveSibling("cat.txt"),cat?"1":"0");
                }
            }
            fit=next;selection=-1;Morn.notice="";
            return true;
        }catch(IOException|RuntimeException e){Morn.notice="Couldn't save the locker.";return false;}
    }
    static final Fit EMPTY=Fit.initial();
    static Fit visible(){
        if(Morn.wallet!=null && Morn.wallet.hideCosmetics && selection<0)return EMPTY;
        Fit worn=fit.dressed();
        if(selection<0||worn.has(selection))return worn;
        return fit.toggle(selection).dressed();
    }
    static Item visibleCloak(){
        for(int i:visible().gear)if(ITEMS[i].group.equals("Cloaks"))return ITEMS[i];
        return null;
    }
    static boolean cloak(){return visibleCloak()!=null;}
}
