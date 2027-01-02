package app.morn.client;

import java.util.*;
import net.fabricmc.fabric.api.client.networking.v1.*;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.resources.Identifier;

final class SharedCosmetics {
    private static final Map<UUID,Integer> peers=new HashMap<>();
    private static final Map<Integer,Integer> entities=new HashMap<>();
    private static int sent=-1,cooldown;
    static final Identifier VIDAV_PRINT=Identifier.fromNamespaceAndPath("morn","textures/peer-vidav.png");
    static final Identifier VIDAV_GLOW=Identifier.fromNamespaceAndPath("morn","textures/peer-vidav-moon.png");
    // Display-only, never inserted into the account's unlock catalogue.
    static final Catalog.Item VIDAV=new Catalog.Item("VidavAFK × Morn","Cloaks","back","body",
        new float[][]{{0,-8,2.71f,10,16,.36f,591629,1,-2}},null,false,true);
    static void reset(){peers.clear();entities.clear();sent=-1;cooldown=0;}
    static void register(){
        ClientPlayConnectionEvents.JOIN.register((c,s,mc)->reset());
        ClientPlayConnectionEvents.DISCONNECT.register((c,mc)->reset());
        ClientPlayNetworking.registerGlobalReceiver(Presence.CosmeticPeer.TYPE,(packet,ctx)->{
            if(!GlowMode.valid(packet.packed()))return;
            if(packet.packed()==0)peers.remove(packet.profile());
            else if(peers.size()<4096||peers.containsKey(packet.profile()))peers.put(packet.profile(),packet.packed());
        });
    }
    static int equipped(){
        var w=Morn.wallet;
        if(w==null||w.hideCosmetics||w.hideSharedCosmetics)return 0;
        int cloak=0;
        for(int i:Catalog.fit.dressed().gear())if(Catalog.ITEMS[i].moonGlow())cloak=w.cloakGlow+1;
        int halo=Catalog.equippedHalo();
        return GlowMode.pack(cloak,halo,halo==0?0:w.haloGlow);
    }
    static void tick(Minecraft mc){
        if(mc.getConnection()==null||mc.player==null||mc.level==null){reset();return;}
        entities.clear();
        for(var p:mc.level.players()){
            int look=peers.getOrDefault(p.getUUID(),0);
            if(look!=0)entities.put(p.getId(),look);
        }
        if(!ClientPlayNetworking.canSend(Presence.Look.TYPE))return;
        if(cooldown>0)cooldown--;
        int value=equipped();
        if(value!=sent&&(cooldown==0||value==0)){
            ClientPlayNetworking.send(new Presence.Look(value));sent=value;cooldown=6;
        }
    }
    static boolean local(AvatarRenderState state){
        var player=Minecraft.getInstance().player;
        return player!=null&&player.getId()==state.id;
    }
    static int remote(AvatarRenderState state){return local(state)?0:entities.getOrDefault(state.id,0);}
    static boolean remoteCape(UUID id){return GlowMode.cloak(peers.getOrDefault(id,0))!=0;}
    static Catalog.Item cloak(AvatarRenderState state){
        return local(state)?Catalog.visibleCloak():GlowMode.cloak(remote(state))==0?null:VIDAV;
    }
    static int cloakMode(AvatarRenderState state){
        return local(state)?Morn.wallet.cloakGlow:GlowMode.cloak(remote(state))-1;
    }
    static int cloakAlpha(AvatarRenderState state){return alpha(cloakMode(state));}
    static boolean fullPrint(AvatarRenderState state){
        int mode=cloakMode(state);
        return (mode==GlowMode.FULL||mode==GlowMode.BLINK)&&alpha(mode)==255;
    }
    static int haloAlpha(AvatarRenderState state){
        return alpha(local(state)?Morn.wallet.haloGlow:GlowMode.haloMode(remote(state)));
    }
    private static int alpha(int mode){
        return GlowMode.alpha(mode,WorldTime.dayTicks(),System.nanoTime(),Morn.wallet!=null&&Morn.wallet.instantMotion);
    }
}
