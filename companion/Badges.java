package app.morn.client;

import java.util.*;
import net.fabricmc.fabric.api.client.networking.v1.*;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

final class Badges {
    private static final Set<UUID> peers=new HashSet<>();
    private static boolean sharing;
    private static int cooldown;
    // Morn sets this path at launch. Manually loading the jar doesn't opt in.
    static final boolean launched=!System.getProperty("morn.wardrobe","").isBlank();
    private static boolean enabled(){return launched && Morn.wallet!=null && !Morn.wallet.hideBadge;}
    static void reset(){Outfits.reset();peers.clear();sharing=false;cooldown=0;}
    static void register(){
        Outfits.register();
        ClientPlayConnectionEvents.DISCONNECT.register((c,mc)->reset());
        ClientPlayConnectionEvents.JOIN.register((c,s,mc)->reset());
        ClientPlayNetworking.registerGlobalReceiver(Presence.Peer.TYPE,(change,ctx)->{
            if(sharing && enabled() && ctx.client().getConnection()!=null)
                apply(peers,change);
        });
    }
    static void apply(Set<UUID> known,Presence.Peer change){
        if(!change.visible())known.remove(change.profile());
        else if(known.size()<4096)known.add(change.profile());
    }
    static void tick(Minecraft mc){
        if(mc.getConnection()==null || mc.player==null){reset();return;}
        Outfits.tick(mc,sharing && enabled());
        if(cooldown>0)cooldown--;
        if(enabled()==sharing || (enabled() && cooldown>0))return;
        if(!ClientPlayNetworking.canSend(Presence.Hello.TYPE)){reset();cooldown=20;return;}
        sharing=enabled();
        peers.clear();
        ClientPlayNetworking.send(new Presence.Hello(sharing));
        cooldown=10;
    }
    static boolean known(UUID id,UUID local,Set<UUID> active,boolean show){
        return show && id!=null && (id.equals(local)||active.contains(id));
    }
    static Component display(UUID id,Component name){
        if(id==null || name==null || !enabled())return name;
        var mc=Minecraft.getInstance();
        UUID local=mc.getUser().getProfileId();
        if(!id.equals(local) && (mc.getConnection()==null || mc.getConnection().getPlayerInfo(id)==null))return name;
        return known(id,local,peers,true)?Catalog.tagged(name):name;
    }
}
