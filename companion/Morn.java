package app.morn.client;

import com.google.gson.Gson;
import com.zigythebird.playeranimcore.animation.Animation;
import com.zigythebird.playeranimcore.loading.PlayerAnimatorLoader;
import io.github.kosmx.emotes.api.events.client.ClientEmoteAPI;
import io.github.kosmx.emotes.main.EmoteHolder;
import io.github.kosmx.emotes.main.mixinFunctions.IPlayerEntity;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityRenderLayerRegistrationCallback;
import net.fabricmc.fabric.api.client.screen.v1.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.inventory.CreativeModeInventoryScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundSource;

public final class Morn implements ClientModInitializer {
    static final Gson JSON = new Gson();
    static final String[] ITEMS = {"Solar sweep", "Cross step", "Gilded horns", "Aurora wings"};
    static final int[] PRICES = {50, 50, 75, 100};
    static final UUID[] DANCES = new UUID[10];
    static final String PREFIX = "6711aa47-ddd3-48b8-8358-927f58bb";
    static final EmoteHolder[] extra = new EmoteHolder[2];
    static Wallet wallet;
    static boolean creator;
    static String notice = "";
    private static int ticks;
    private static Path save;
    private static SimpleSoundInstance song;
    private static UUID playing;
    static final class Wallet {
        int coins = 50, purchases, active;
        boolean horns, wings, mute, hideInventory, hideBadge;
        int head, specs, back, pet, banner, dye;
        String pixels = "";
        void normalize() {
            head=Math.floorMod(head,4);
            specs=Math.floorMod(specs,4);
            back=Math.floorMod(back,3);
            pet=Math.floorMod(pet,3);
            banner=Math.floorMod(banner,5);
            dye=Math.floorMod(dye,6);
            if(pixels==null || !pixels.matches("[0-9a-f]{160}")) pixels="";
        }
        boolean owned(int index) {
            return creator || (purchases & (1 << index)) != 0;
        }
        boolean buy(int index) {
            if (index < 0 || index >= PRICES.length || owned(index) || coins < PRICES[index]) return false;
            coins -= PRICES[index];
            purchases |= 1 << index;
            return true;
        }
        boolean earn() {
            if (++active < 300) return false;
            active = 0;
            coins = Math.min(999999, coins + 25);
            return true;
        }
    }

    static Reader resource(String name) {
        return new InputStreamReader(Objects.requireNonNull(Morn.class.getResourceAsStream("/assets/morn/"+name)), StandardCharsets.UTF_8);
    }
    static void persist() {
        try {
            Files.createDirectories(save.getParent());
            Path tmp = Files.createTempFile(save.getParent(), "morn", ".tmp");
            try {
                Files.writeString(tmp, JSON.toJson(wallet));
                Files.move(tmp, save, StandardCopyOption.REPLACE_EXISTING);
            } finally { Files.deleteIfExists(tmp); }
        } catch (IOException e) { notice = "Could not save Morn settings."; }
    }

    private static void load(Minecraft mc) {
        creator = UUID.fromString("ee9f25a8-443d-46ab-893e-7906168659fe").equals(mc.getUser().getProfileId());
        for (int n=0;n<DANCES.length;n++) DANCES[n] = UUID.fromString(PREFIX + "%04x".formatted(n));
        save = FabricLoader.getInstance().getConfigDir().resolve("morn").resolve(mc.getUser().getProfileId()+".json");
        if (Files.isRegularFile(save)) {
            try { wallet = JSON.fromJson(Files.readString(save), Wallet.class); }
            catch (RuntimeException | IOException e) { notice = "Could not read local Morn Coins."; }
        }
        if (wallet == null) wallet = new Wallet();
        wallet.normalize();
        Catalog.load();
    }

    @Override public void onInitializeClient() {
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents.CLIENT_STARTED.register(Morn::load);
        Badges.register();
        ScreenEvents.AFTER_INIT.register((client,screen,w,h) -> {
            if (!(screen instanceof InventoryScreen || screen instanceof CreativeModeInventoryScreen)) return;
            if (wallet==null || wallet.hideInventory) return;
            int size=w<430 || h<280?73:114;
            int height=size==73?14:21;
            Screens.getWidgets(screen).add(new Button(w-size-7,h-height-5,size,height,
                Component.literal("Open Morn Client"), b->client.gui.setScreen(new Wardrobe(screen,false)),supplier->supplier.get()) {
                @Override protected void extractContents(GuiGraphicsExtractor g,int mx,int my,float dt) {
                    int colour=isHoveredOrFocused()?0xffff77ad:0xffffffff;
                    var font=client.font;
                    var brand=Component.literal("MORN").withStyle(net.minecraft.ChatFormatting.BOLD);
                    float scale=(getWidth()-2f)/(font.width(brand)+font.width("CLIENT")+24);
                    g.pose().pushMatrix();
                    g.pose().translate(getX()+1,getY()+getHeight()*.5f).scale(scale,scale);
                    logo(g,-1,-9);
                    g.text(font,brand,19,-4,colour,true);
                    g.text(font,"CLIENT",24+font.width(brand),-4,colour,true);
                    g.pose().popMatrix();
                }
            });
        });
        LivingEntityRenderLayerRegistrationCallback.EVENT.register((type,renderer,helper,ctx) -> {
            if (renderer instanceof AvatarRenderer<?> avatar) helper.register(new Attachments(avatar));
        });
        ClientTickEvents.END_CLIENT_TICK.register(Morn::tick);
    }

    static void logo(GuiGraphicsExtractor g,int x,int y){
        g.blit(net.minecraft.client.renderer.RenderPipelines.GUI_TEXTURED,Catalog.BADGE,x,y,0f,0f,18,18,192,192,192,192);
    }

    private static UUID currentRoutine(Minecraft mc){
        if(wallet==null||wallet.mute||mc.player==null||mc.level==null)return null;
        if(mc.gui.screen() instanceof Wardrobe && Catalog.demo>=0)
            return Catalog.demo<Catalog.ALL.length?Catalog.id(Catalog.demo):null;
        if(!((Object)mc.player instanceof IPlayerEntity avatar)||!avatar.isPlayingEmote())return null;
        var ctrl=avatar.emotecraft$getEmote();
        var animation=ctrl==null?null:ctrl.getCurrentAnimationInstance();
        return animation==null?null:animation.uuid();
    }
    private static void music(Minecraft mc){
        UUID id=currentRoutine(mc);
        if(Objects.equals(id,playing))return;
        if(song!=null)mc.getSoundManager().stop(song);
        song=null;
        playing=id;
        if(id==null)return;
        Integer index=Catalog.BY_ID.get(id);
        String track=index==null?null:Catalog.TRACKS[index];
        if(track==null)return;
        song=new SimpleSoundInstance(net.minecraft.resources.Identifier.fromNamespaceAndPath("morn",track),
            SoundSource.RECORDS,.65f,1f,net.minecraft.util.RandomSource.create(),true,0,
            net.minecraft.client.resources.sounds.SoundInstance.Attenuation.NONE,0,0,0,true);
        mc.getSoundManager().play(song);
    }

    private static EmoteHolder dance(int index) {
        if (index<8) return EmoteHolder.getEmoteFromUuid(DANCES[index]);
        int n=index-8;
        if (!wallet.owned(n)) return null;
        if (extra[n]==null || EmoteHolder.getEmoteFromUuid(DANCES[index])==null) {
            try (Reader input=resource("bonus"+n+".json")) {
                Animation anim=PlayerAnimatorLoader.GSON.fromJson(input,Animation.class);
                extra[n]=EmoteHolder.addEmoteToList(anim,null);
            } catch (RuntimeException | IOException e) { notice="Emote could not load."; }
        }
        return extra[n];
    }
    static boolean play(int i) {
        var dance=dance(i);
        return dance!=null && dance.playEmote();
    }

    private static void tick(Minecraft mc) {
        Badges.tick(mc);
        music(mc);
        if (wallet==null || mc.player==null || mc.level==null) {
            Skins.reset();
            return;
        }
        if (mc.gui.screen()==null && (mc.options.keyShift.isDown() || mc.options.keyAttack.isDown())
          && (Object)mc.player instanceof IPlayerEntity avatar && avatar.isPlayingEmote() && !avatar.emotecraft$isForcedEmote()) {
            ClientEmoteAPI.stopEmote();
        }
        if (++ticks%20!=0) return;
        if(ticks==40)Catalog.installed();

        if (mc.gui.screen()==null && !mc.isPaused() && mc.isWindowActive()) {
            if (wallet.earn()) {
                persist();
                mc.player.sendSystemMessage(Component.literal("+25 Morn Coins"));
            } else if (wallet.active%60==0) persist();
        }
    }
}
