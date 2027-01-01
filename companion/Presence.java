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

    record Wear(String gear) implements CustomPacketPayload {
        static final Type<Wear> TYPE=new Type<>(Identifier.fromNamespaceAndPath("morn","wear_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,Wear> CODEC=StreamCodec.composite(
            ByteBufCodecs.stringUtf8(PresenceLooks.LIMIT),Wear::gear,Wear::new);
        public Type<Wear> type(){return TYPE;}
    }
    record Outfit(UUID profile,String gear) implements CustomPacketPayload {
        static final Type<Outfit> TYPE=new Type<>(Identifier.fromNamespaceAndPath("morn","outfit_v1"));
        static final StreamCodec<RegistryFriendlyByteBuf,Outfit> CODEC=StreamCodec.composite(
            UUIDUtil.STREAM_CODEC,Outfit::profile,ByteBufCodecs.stringUtf8(PresenceLooks.LIMIT),Outfit::gear,Outfit::new);
        public Type<Outfit> type(){return TYPE;}
    }
    private record Look(String gear,int tick) {}
    private final Map<ServerGamePacketListenerImpl,Look> looks=new HashMap<>();

    private void change(MinecraftServer server,ServerPlayer sender,String gear,boolean leaving){
        var connection=sender.connection;
        var before=looks.get(connection);
        int now=server.getTickCount();
        if(leaving){
            if(looks.remove(connection)==null || before.gear().isEmpty())return;
        }else{
            if(!active.contains(connection)||!ServerPlayNetworking.canSend(sender,Outfit.TYPE))return;
            if(before!=null && (before.gear().equals(gear)||(!gear.isEmpty()&&now-before.tick()<5)))return;
            if(!PresenceLooks.valid(sender.getUUID(),gear))return;
            looks.put(connection,new Look(gear,now));
        }
        var update=new Outfit(sender.getUUID(),gear);
        for(var other:PlayerLookup.all(server)){
            if(other.connection==connection)continue;
            Look theirs=looks.get(other.connection);
            if(theirs==null)continue;
            if((before!=null||!gear.isEmpty())&&ServerPlayNetworking.canSend(other,Outfit.TYPE))
                ServerPlayNetworking.send(other,update);
            if(before==null&&!theirs.gear().isEmpty())
                ServerPlayNetworking.send(sender,new Outfit(other.getUUID(),theirs.gear()));
        }
    }

    private final Set<ServerGamePacketListenerImpl> active=new HashSet<>();
    private final Map<ServerGamePacketListenerImpl,Integer> last=new HashMap<>();
    private static boolean accepts(ServerPlayer p){return ServerPlayNetworking.canSend(p,Peer.TYPE);}
    private void announce(MinecraftServer server,ServerGamePacketListenerImpl connection,boolean visible){
        if(!(visible?active.add(connection):active.remove(connection)))return;
        var sender=connection.player;
        if(!visible)change(server,sender,"",true);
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
        PayloadTypeRegistry.serverboundPlay().register(Wear.TYPE,Wear.CODEC);
        PayloadTypeRegistry.clientboundPlay().register(Outfit.TYPE,Outfit.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(Wear.TYPE,(wear,context)->
            change(context.server(),context.player(),wear.gear(),false));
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
            last.remove(connection);
            announce(server,connection,false);
        });
        ServerLifecycleEvents.SERVER_STOPPED.register(server->{active.clear();last.clear();looks.clear();});
    }
}
