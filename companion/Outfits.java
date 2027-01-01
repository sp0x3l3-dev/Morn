package app.morn.client;

import java.util.*;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;

// Keys are stable across launchers even when their private imports and live catalogues differ.
final class Outfits {
    private static final Map<UUID,Catalog.Fit> peers=new HashMap<>();
    private static String sent;
    private static int delay;
    private static int retry;

    static void reset(){
        peers.clear();sent=null;delay=0;retry=0;
        CapeCloth.clear();
    }
    static String key(int i){
        String id=Catalog.ITEMS[i].customId();
        return id==null?"b"+i:id;
    }
    static String encode(UUID id,Catalog.Fit fit){
        StringJoiner keys=new StringJoiner(",");
        for(int i:fit.gear()){
            String key=key(i);
            if(Catalog.owned(i)&&PresenceLooks.allowed(id,key))keys.add(key);
        }
        return keys.toString();
    }
    static Catalog.Fit decode(UUID id,String gear){
        if(gear.isEmpty()||!PresenceLooks.valid(id,gear))return Catalog.EMPTY;
        Set<String> used=new HashSet<>();
        int[] indices=new int[9];
        int count=0;
        for(String part:gear.split(",")){
            for(int i=0;i<Catalog.ITEMS.length;i++){
                if(!part.equals(key(i))||!Catalog.wearable(i))continue;
                if(!used.add(Catalog.ITEMS[i].slot()))return Catalog.EMPTY;
                indices[count++]=i;
                break;
            }
        }
        return new Catalog.Fit(Catalog.EMPTY.wheel(),Arrays.copyOf(indices,count));
    }
    static void register(){
        ClientPlayNetworking.registerGlobalReceiver(Presence.Outfit.TYPE,(update,ctx)->{
            if(sent==null||ctx.client().getConnection()==null)return;
            UUID id=update.profile();
            if(peers.size()>=4096&&!peers.containsKey(id))return;
            var fit=decode(id,update.gear());
            if(fit.gear().length==0)peers.remove(id);
            else peers.put(id,fit);
        });
    }
    static void tick(Minecraft mc,boolean sharing){
        if(!sharing){if(sent!=null)reset();return;}
        if(delay>0){delay--;return;}
        delay=9;
        if(!ClientPlayNetworking.canSend(Presence.Wear.TYPE))return;
        var w=Morn.wallet;
        String gear=w.hideCosmetics||w.hideOutfit?"":encode(mc.player.getUUID(),Catalog.fit.dressed());
        // Retry once after a lag burst. The server drops identical updates before broadcasting.
        if(!gear.equals(sent))retry=3;
        else if(retry==0 || --retry>0)return;
        ClientPlayNetworking.send(new Presence.Wear(gear));
        sent=gear;
    }
    static Catalog.Fit remote(UUID id){
        if(Morn.wallet==null||Morn.wallet.hideCosmetics||Morn.wallet.hideBadge)return Catalog.EMPTY;
        return peers.getOrDefault(id,Catalog.EMPTY);
    }
    static Catalog.Fit remote(int entity){
        var level=Minecraft.getInstance().level;
        return level!=null && level.getEntity(entity) instanceof AbstractClientPlayer p
            ?remote(p.getUUID()):Catalog.EMPTY;
    }
    static Catalog.Item cloak(Catalog.Fit fit){
        for(int i:fit.gear())if("Cloaks".equals(Catalog.ITEMS[i].group()))return Catalog.ITEMS[i];
        return null;
    }
}
