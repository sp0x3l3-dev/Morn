package app.morn.client;

import com.google.gson.Gson;
import com.zigythebird.playeranimcore.animation.Animation;
import com.zigythebird.playeranimcore.loading.PlayerAnimatorLoader;
import io.github.kosmx.emotes.PlatformTools;
import io.github.kosmx.emotes.api.events.client.ClientEmoteAPI;
import io.github.kosmx.emotes.api.events.client.ClientEmoteEvents;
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
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;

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
    private static boolean prepared;
    private static int ticks;
    private static Path save;
    private static int previousSound = -1;
    private static long lastSound;
    static final class Wallet {
        int coins = 50, purchases, active;
        boolean horns, wings, mute;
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
    }

    @Override public void onInitializeClient() {
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents.CLIENT_STARTED.register(Morn::load);
        ScreenEvents.AFTER_INIT.register((client,screen,w,h) -> {
            if (!(screen instanceof InventoryScreen || screen instanceof CreativeModeInventoryScreen)) return;
            if (wallet==null) return;
            int size=w<430 || h<280?73:114;
            int height=size==73?14:21;
            Screens.getWidgets(screen).add(new Button(w-size-7,h-height-5,size,height,
                Component.literal("Open Morn Client"), b->client.gui.setScreen(new Studio(screen)),supplier->supplier.get()) {
                @Override protected void extractContents(GuiGraphicsExtractor g,int mx,int my,float dt) {
                    int colour=isHoveredOrFocused()?0xffff77ad:0xffffffff;
                    var font=client.font;
                    var brand=Component.literal("MORN").withStyle(net.minecraft.ChatFormatting.BOLD);
                    float scale=(getWidth()-2f)/(font.width(brand)+font.width("CLIENT")+24);
                    g.pose().pushMatrix();
                    g.pose().translate(getX()+1,getY()+getHeight()*.5f).scale(scale,scale);
                    mark(g,1,-5,0x99000000);
                    mark(g,0,-6,colour);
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
        ClientEmoteEvents.EMOTE_PLAY.register((anim,speed,who) -> {
            Minecraft mc = Minecraft.getInstance();
            if (mc.getUser().getProfileId().equals(who))
                mc.execute(() -> cue(mc, anim.uuid()));
        });
    }

    static void logo(GuiGraphicsExtractor g, int x, int y) { mark(g,x,y,0xffff4287); }
    private static void mark(GuiGraphicsExtractor g,int x,int y,int colour) {
        String[] rows = {"           ## ","          ####","           ## ",
            "      ##      ","##   ####   ##","### ### ## ###","#### #  # ####",
            "## ##    ## ##","##          ##","##          ##","##          ##","##          ##"};
        for (int j=0;j<rows.length;j++) for (int i=0;i<rows[j].length();i++)
            if (rows[j].charAt(i)=='#') g.fill(x+i,y+j,x+i+1,y+j+1,colour);
    }

    private static void cue(Minecraft mc, UUID id) {
        if (wallet==null || wallet.mute || mc.player==null) return;
        int i = Arrays.asList(DANCES).indexOf(id);
        if (i < 0) return;
        long now = System.nanoTime();
        if (previousSound == i && now-lastSound < 300_000_000L) return;
        previousSound=i;
        lastSound=now;
        SoundEvent event = switch(i) {
            case 0 -> SoundEvents.TRIPWIRE_CLICK_ON;
            case 1 -> SoundEvents.BUNDLE_DROP_CONTENTS;
            case 2 -> SoundEvents.AMETHYST_BLOCK_CHIME;
            case 3 -> SoundEvents.PISTON_EXTEND;
            case 4 -> SoundEvents.ENDER_DRAGON_FLAP;
            case 5 -> SoundEvents.PLAYER_ATTACK_SWEEP;
            case 6 -> SoundEvents.BREEZE_JUMP;
            case 7 -> SoundEvents.FIREWORK_ROCKET_TWINKLE;
            case 8 -> SoundEvents.EXPERIENCE_ORB_PICKUP;
            default -> SoundEvents.NOTE_BLOCK_HAT.value();
        };
        mc.getSoundManager().play(SimpleSoundInstance.forUI(event, .91f+i*.045f, .39f));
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
    static boolean fillWheel() {
        var pages = PlatformTools.getConfig().fastMenuEmotes;
        if (pages == null || pages.length==0) return false;
        var first = new EmoteHolder[8];
        for (int i=0;i<8;i++) {
            first[i]=dance(i);
            if (first[i]==null) return false;
        }
        // Keep personal wheel pages intact. Prefer page one if it is empty.
        int free=-1;
        for (int p=0;p<pages.length;p++) {
            var page=pages[p];
            if (page==null || page.length<8) continue;
            boolean empty=true, existing=true;
            for (int j=0;j<8;j++) {
                if (page[j]!=null) empty=false;
                if (page[j]==null || !DANCES[j].equals(page[j].getUuid())) existing=false;
            }
            if (existing) { free=-2; break; }
            if (empty && free<0) free=p;
        }
        if (free>=0) System.arraycopy(first,0,pages[free],0,8);
        for (int i=8;i<10;i++) {
            var bonus=dance(i);
            if (bonus==null) continue;
            EmoteHolder[] available=null;
            int slot=-1;
            boolean present=false;
            for (var page: pages) if (page!=null) {
                for (int j=0;j<page.length;j++) {
                    if (page[j]!=null && DANCES[i].equals(page[j].getUuid())) {
                        page[j]=bonus;
                        present=true;
                    } else if (page[j]==null && available==null) { available=page; slot=j; }
                }
            }
            if (!present && available!=null) available[slot]=bonus;
        }
        return free!=-1;
    }

    static boolean play(int i) {
        var dance=dance(i);
        return dance!=null && dance.playEmote();
    }

    private static void tick(Minecraft mc) {
        if (wallet==null || mc.player==null || mc.level==null) {
            prepared=false;
            Skins.reset();
            return;
        }
        if (mc.gui.screen()==null && (mc.options.keyShift.isDown() || mc.options.keyAttack.isDown())
          && (Object)mc.player instanceof IPlayerEntity avatar && avatar.isPlayingEmote() && !avatar.emotecraft$isForcedEmote()) {
            ClientEmoteAPI.stopEmote();
        }
        if (++ticks%20!=0) return;
        if (!prepared && ticks%60==0) prepared=fillWheel();
        if (mc.gui.screen()==null && !mc.isPaused() && mc.isWindowActive()) {
            if (wallet.earn()) {
                persist();
                mc.player.sendSystemMessage(Component.literal("+25 Morn Coins"));
            } else if (wallet.active%60==0) persist();
        }
    }
}
