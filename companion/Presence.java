package app.morn.client;

import java.util.*;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.networking.v1.*;
import net.minecraft.core.UUIDUtil;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.*;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.ServerGamePacketListenerImpl;

// Optional Fabric server relay. There is no chat, external lookup, or account data.
// The sender can change only their own session. This is presence, not authentication.
public final class Presence implements ModInitializer {
    record Hello(boolean visible) implements CustomPacketPayload {
        static final Type<Hello> TYPE = new Type<>(Identifier.fromNamespaceAndPath("morn","announce_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,Hello> CODEC =
            StreamCodec.composite(ByteBufCodecs.BOOL,Hello::visible,Hello::new);
        public Type<Hello> type(){return TYPE;}
    }
    record Peer(UUID profile,boolean visible) implements CustomPacketPayload {
        static final Type<Peer> TYPE = new Type<>(Identifier.fromNamespaceAndPath("morn","badge_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,Peer> CODEC =
            StreamCodec.composite(UUIDUtil.STREAM_CODEC,Peer::profile,ByteBufCodecs.BOOL,Peer::visible,Peer::new);
        public Type<Peer> type(){return TYPE;}
    }

    record Look(int packed) implements CustomPacketPayload {
        static final Type<Look> TYPE=new Type<>(Identifier.fromNamespaceAndPath("morn","cosmetics_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,Look> CODEC=
            StreamCodec.composite(ByteBufCodecs.VAR_INT,Look::packed,Look::new);
        public Type<Look> type(){return TYPE;}
    }
    record CosmeticPeer(UUID profile,int packed) implements CustomPacketPayload {
        static final Type<CosmeticPeer> TYPE=new Type<>(Identifier.fromNamespaceAndPath("morn","cosmetic_peer_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,CosmeticPeer> CODEC=
            StreamCodec.composite(UUIDUtil.STREAM_CODEC,CosmeticPeer::profile,ByteBufCodecs.VAR_INT,CosmeticPeer::packed,CosmeticPeer::new);
        public Type<CosmeticPeer> type(){return TYPE;}
    }
    private final Map<ServerGamePacketListenerImpl,Integer> looks=new HashMap<>();
    private final Map<ServerGamePacketListenerImpl,Integer> lookTicks=new HashMap<>();
    private void look(MinecraftServer server,ServerGamePacketListenerImpl connection,int value){
        boolean first=!looks.containsKey(connection);
        Integer old=looks.put(connection,value);
        if(!first&&Objects.equals(old,value))return;
        for(var other:PlayerLookup.all(server)){
            if(other.connection==connection||!ServerPlayNetworking.canSend(other,CosmeticPeer.TYPE))continue;
            ServerPlayNetworking.send(other,new CosmeticPeer(connection.player.getUUID(),value));
            if(first){
                int equipped=looks.getOrDefault(other.connection,0);
                if(equipped!=0)ServerPlayNetworking.send(connection.player,new CosmeticPeer(other.getUUID(),equipped));
            }
        }
    }
    private final Set<ServerGamePacketListenerImpl> active=new HashSet<>();
    private final Map<ServerGamePacketListenerImpl,Integer> last=new HashMap<>();
    private static boolean accepts(ServerPlayer p){return ServerPlayNetworking.canSend(p,Peer.TYPE);}
    private void announce(MinecraftServer server,ServerGamePacketListenerImpl connection,boolean visible){
        if(!(visible?active.add(connection):active.remove(connection)))return;
        var sender=connection.player;
        var change=new Peer(sender.getUUID(),visible);
        for(var other:PlayerLookup.all(server)){
            if(other.connection==connection||!active.contains(other.connection))continue;
            if(accepts(other))ServerPlayNetworking.send(other,change);
            if(visible)ServerPlayNetworking.send(sender,new Peer(other.getUUID(),true));
        }
    }
    @Override public void onInitialize(){
        PayloadTypeRegistry.serverboundPlay().register(Hello.TYPE,Hello.CODEC);
        PayloadTypeRegistry.clientboundPlay().register(Peer.TYPE,Peer.CODEC);
        PayloadTypeRegistry.serverboundPlay().register(Look.TYPE,Look.CODEC);
        PayloadTypeRegistry.clientboundPlay().register(CosmeticPeer.TYPE,CosmeticPeer.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(Look.TYPE,(packet,context)->{
            var sender=context.player();
            if(!GlowMode.valid(packet.packed())||!ServerPlayNetworking.canSend(sender,CosmeticPeer.TYPE))return;
            int now=context.server().getTickCount();
            Integer lastLook=lookTicks.get(sender.connection);
            if(packet.packed()!=0 && lastLook!=null && now-lastLook<5)return;
            lookTicks.put(sender.connection,now);
            look(context.server(),sender.connection,packet.packed());
        });
        ServerPlayNetworking.registerGlobalReceiver(Hello.TYPE,(hello,context)->{
            var sender=context.player();
            var server=context.server();
            if(!accepts(sender))return;
            int now=server.getTickCount();
            Integer before=last.get(sender.connection);
            if(hello.visible() && before!=null && now-before<5)return;
            if(hello.visible())last.put(sender.connection,now);
            announce(server,sender.connection,hello.visible());
        });
        ServerPlayConnectionEvents.DISCONNECT.register((connection,server)->{
            lookTicks.remove(connection);
            if(looks.containsKey(connection))look(server,connection,0);
            looks.remove(connection);
            last.remove(connection);
            announce(server,connection,false);
        });
        ServerLifecycleEvents.SERVER_STOPPED.register(server->{active.clear();last.clear();looks.clear();lookTicks.clear();});
    }
}
