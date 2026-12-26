package app.morn.client;

import com.google.common.collect.ImmutableMultimap;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
import com.mojang.authlib.properties.Property;
import com.mojang.authlib.properties.PropertyMap;
import java.awt.image.BufferedImage;
import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.PlayerSkin;

public final class Skins {
    private static final Map<UUID,PlayerSkin> CURRENT = new ConcurrentHashMap<>();
    private static final Duration LIMIT = Duration.ofSeconds(15);
    private static final String PNG = "data:image/png;base64,";
    private static final URI UPLOAD = URI.create("https://api.minecraftservices.com/minecraft/profile/skins");
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(LIMIT)
        .followRedirects(HttpClient.Redirect.NEVER).build();
    private static long nextRefresh;
    static boolean busy;
    static String status="";
    record Outfit(String name,String variant,byte[] data,BufferedImage face) {}
    private record Entry(String name,String variant,String image) {}
    static final CompletableFuture<List<Outfit>> SAVED=CompletableFuture.supplyAsync(Skins::read);

    public static PlayerSkin override(UUID id) { return CURRENT.get(id); }
    static void reset() { if (!CURRENT.isEmpty()) CURRENT.clear(); }

    private static List<Outfit> read() {
        List<Outfit> list=new ArrayList<>();
        try {
            var file=Path.of(System.getProperty("morn.wardrobe"));
            if (Files.size(file)>17*1024*1024) return List.of();
            var entries=Morn.JSON.fromJson(Files.readString(file),Entry[].class);
            for (var row:entries) {
                if (list.size()>=64) break;
                try {
                    if (!Set.of("slim","classic").contains(row.variant) || !row.image.startsWith(PNG)) continue;
                    byte[] data=Base64.getDecoder().decode(row.image.substring(PNG.length()));
                    if (data.length<33 || data.length>2097152) continue;
                    ByteBuffer header=ByteBuffer.wrap(data);
                    if (header.getLong()!=0x89504e470d0a1a0aL || header.getInt(16)!=64 ||
                        (header.getInt(20)!=64 && header.getInt(20)!=32)) continue;
                    {
                        var face=ImageIO.read(new MemoryCacheImageInputStream(new ByteArrayInputStream(data)));
                        if (face!=null && face.getWidth()==64 && face.getHeight()>=32)
                            list.add(new Outfit(row.name.replaceAll("[\\p{Cntrl}§]",""),row.variant,data,face));
                    }
                } catch (IOException | RuntimeException ignored) { /* Skip one malformed image. */ }
            }
        } catch (IOException | RuntimeException ignored) { return List.of(); }
        return List.copyOf(list);
    }

    static HttpRequest.BodyPublisher form(Outfit outfit,String boundary) {
        var head="--"+boundary+"\r\nContent-Disposition: form-data; name=\"variant\"\r\n\r\n"
            +outfit.variant+"\r\n--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"skin.png\""
            +"\r\nContent-Type: image/png\r\n\r\n";
        return HttpRequest.BodyPublishers.ofByteArrays(List.of(head.getBytes(StandardCharsets.US_ASCII),
            outfit.data,("\r\n--"+boundary+"--\r\n").getBytes(StandardCharsets.US_ASCII)));
    }

    // Never write a credential, request, exception message or response body to disk or chat.
    static void wear(Minecraft mc,Outfit outfit) {
        if (busy || mc.player==null) return;
        busy=true;
        status="Sending skin to Minecraft…";
        var user=mc.getUser();
        var level=mc.level;
        CompletableFuture.supplyAsync(()->{
            String boundary="Morn"+UUID.randomUUID();
            try {
                var call=HttpRequest.newBuilder(UPLOAD).timeout(LIMIT)
                    .header("Authorization","Bearer "+user.getAccessToken())
                    .header("Content-Type","multipart/form-data; boundary="+boundary)
                    .POST(form(outfit,boundary)).build();
                return HTTP.send(call,HttpResponse.BodyHandlers.discarding()).statusCode();
            } catch (Exception ignored) { return 0; }
        }).whenCompleteAsync((code,error)->{
            busy=false;
            if (error!=null || code==null || code==0) status="Network error. Check your profile before retrying.";
            else if (code==401 || code==403) status="Sign in to Minecraft again, then retry.";
            else if (code==429) status="Too many changes. Wait before trying again.";
            else if (code/100!=2) status="Skin change rejected by Minecraft ("+code+").";
            else {
                status="Skin saved. Rejoin if the old one still shows.";
                if (mc.level==level) refresh(mc,true);
            }
        },mc);
    }

    private static Optional<PlayerSkin> lookup(Minecraft mc,UUID id) {
        String compact=id.toString().replace("-","");
        try {
            var uri=URI.create("https://sessionserver.mojang.com/session/minecraft/profile/"+compact+"?unsigned=false");
            var req=HttpRequest.newBuilder(uri).timeout(LIMIT).build();
            var response=HTTP.send(req,HttpResponse.BodyHandlers.ofString());
            if (response.statusCode()!=200 || response.body().length()>65536) return Optional.empty();
            var obj=JsonParser.parseString(response.body()).getAsJsonObject();
            if (!compact.equalsIgnoreCase(obj.get("id").getAsString())) return Optional.empty();
            for (var item:obj.getAsJsonArray("properties")) {
                var p=item.getAsJsonObject();
                if (!"textures".equals(p.get("name").getAsString())) continue;
                var prop=new Property("textures",p.get("value").getAsString(),p.get("signature").getAsString());
                var profile=new GameProfile(id,obj.get("name").getAsString(),
                    new PropertyMap(ImmutableMultimap.of("textures",prop)));
                return mc.getSkinManager().get(profile).get(15,TimeUnit.SECONDS).filter(PlayerSkin::secure);
            }
        } catch (Exception ignored) { /* Keep Minecraft's existing skin on failure. */ }
        return Optional.empty();
    }

    static void refresh(Minecraft mc,boolean afterUpload) {
        if (busy || mc.level==null || mc.player==null) return;
        long now=System.nanoTime();
        if (!afterUpload && nextRefresh!=0 && now<nextRefresh) {
            status="Wait one minute between refreshes.";
            return;
        }
        nextRefresh=now+TimeUnit.MINUTES.toNanos(1);
        var level=mc.level;
        var ids=new ArrayList<UUID>();
        ids.add(mc.getUser().getProfileId());
        if (!afterUpload) level.players().stream().filter(p->p!=mc.player)
            .sorted(Comparator.comparingDouble(p->p.distanceToSqr(mc.player)))
            .limit(3).forEach(p->ids.add(p.getUUID()));
        busy=true;
        status=afterUpload?"Saved! Refreshing your skin…":"Refreshing nearby skins…";
        var results=new ConcurrentHashMap<UUID,PlayerSkin>();
        Executor worker=afterUpload?CompletableFuture.delayedExecutor(2,TimeUnit.SECONDS):ForkJoinPool.commonPool();
        CompletableFuture.allOf(ids.stream().map(id->CompletableFuture.runAsync(
            ()->lookup(mc,id).ifPresent(skin->results.put(id,skin)),worker)).toArray(CompletableFuture[]::new))
            .whenCompleteAsync((v,error)->{
                busy=false;
                if (mc.level==level) CURRENT.putAll(results);
                status=afterUpload?"Skin saved. Rejoin if the old one still shows.":
                    "Refreshed "+results.size()+" of "+ids.size()+". Cached skins may take time.";
            },mc);
    }
}
