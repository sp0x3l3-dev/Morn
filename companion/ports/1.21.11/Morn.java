package app.morn.client;

import com.google.gson.Gson;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.fabric.api.client.screen.v1.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.inventory.CreativeModeInventoryScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.network.chat.Component;

public final class Morn implements ClientModInitializer {
    static final Gson JSON = new Gson();
    private static KeyMapping locker, preferences;
    static KeyMapping.Category KEY_CATEGORY;
    static Wallet wallet;
    static boolean creator;
    static String notice = "";
    private static int ticks;
    private static Path save;
    static final class Wallet {
        int coins = 50, purchases, active;
        boolean horns, wings, mute, hideInventory, hideBadge;
        int colours=1, accent, shopUnlocks, emoteUnlocks;
        boolean hideCosmetics;
        boolean classicMenus, instantMotion;
        int head, specs, back, pet, banner, dye;
        String pixels = "";
        void normalize() {
            accent=Math.floorMod(accent,Style.ACCENTS.length);
            emoteUnlocks=Math.max(0,emoteUnlocks);
            head=Math.floorMod(head,4);
            specs=Math.floorMod(specs,4);
            back=Math.floorMod(back,3);
            pet=Math.floorMod(pet,3);
            banner=Math.floorMod(banner,5);
            dye=Math.floorMod(dye,6);
            if(pixels==null || !pixels.matches("[0-9a-f]{160}")) pixels="";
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
        save = FabricLoader.getInstance().getConfigDir().resolve("morn").resolve(mc.getUser().getProfileId()+".json");
        if (Files.isRegularFile(save)) {
            try { wallet = JSON.fromJson(Files.readString(save), Wallet.class); }
            catch (RuntimeException | IOException e) { notice = "Could not read local Morn Coins."; }
        }
        if (wallet == null) wallet = new Wallet();
        wallet.normalize();
        wallet.colours=Math.clamp(wallet.colours,0,2);
        Style.configure(wallet);
        Catalog.load();
        System.out.println("[Morn] Companion client initialized");
    }

    @Override public void onInitializeClient() {
        KEY_CATEGORY=KeyMapping.Category.register(net.minecraft.resources.Identifier.fromNamespaceAndPath("morn","controls"));
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents.CLIENT_STARTED.register(Morn::load);
        locker=KeyBindingHelper.registerKeyBinding(new KeyMapping("key.morn.locker",InputConstants.KEY_RSHIFT,KEY_CATEGORY));
        preferences=KeyBindingHelper.registerKeyBinding(new KeyMapping("key.morn.settings",InputConstants.KEY_RCONTROL,KeyMapping.Category.INVENTORY));
        Badges.register();
        Emotes.register();
        ScreenEvents.AFTER_INIT.register((client,screen,w,h) -> {
            if (!(screen instanceof InventoryScreen || screen instanceof CreativeModeInventoryScreen)) return;
            if (wallet==null || wallet.hideInventory) return;
            int size=w<430 || h<280?73:114;
            int height=size==73?14:21;
            Screens.getButtons(screen).add(new Button(w-size-7,h-height-5,size,height,
                Component.literal("Open Morn Client"), b->client.setScreen(new Wardrobe(screen)),supplier->supplier.get()) {
                @Override protected void renderContents(GuiGraphics g,int mx,int my,float dt) {
                    int colour=isHoveredOrFocused()?0xffff77ad:0xffffffff;
                    var font=client.font;
                    var brand=Component.literal("MORN").withStyle(net.minecraft.ChatFormatting.BOLD);
                    float scale=(getWidth()-2f)/(font.width(brand)+font.width("CLIENT")+24);
                    g.pose().pushMatrix();
                    g.pose().translate(getX()+1,getY()+getHeight()*.5f).scale(scale,scale);
                    logo(g,-1,-9);
                    g.drawString(font,brand,19,-4,colour,true);
                    g.drawString(font,"CLIENT",24+font.width(brand),-4,colour,true);
                    g.pose().popMatrix();
                }
            });
        });
        LivingEntityFeatureRendererRegistrationCallback.EVENT.register((type,renderer,helper,ctx) -> {
            if (renderer instanceof AvatarRenderer<?> avatar) helper.register(new Attachments(avatar));
        });
        ClientTickEvents.END_CLIENT_TICK.register(Morn::tick);
    }

    static void logo(GuiGraphics g,int x,int y){
        g.blit(net.minecraft.client.renderer.RenderPipelines.GUI_TEXTURED,Catalog.BADGE,x,y,0f,0f,18,18,192,192,192,192);
    }

    private static void tick(Minecraft mc) {
        Badges.tick(mc);
        Emotes.tick(mc);
        while(preferences.consumeClick()){
            if(wallet!=null && mc.player!=null && mc.level!=null && mc.screen==null && mc.player.isAlive())
                mc.setScreen(new Wardrobe.Preferences(null));
        }
        while(locker.consumeClick()){
            if(wallet!=null && mc.player!=null && mc.level!=null && mc.screen==null && mc.player.isAlive())
                mc.setScreen(new Wardrobe(null));
        }
        if (wallet==null || mc.player==null || mc.level==null) {
            Skins.reset();
            return;
        }
        if (++ticks%20!=0) return;


        if (mc.screen==null && !mc.isPaused() && mc.isWindowActive()) {
            if (wallet.earn() || wallet.active%60==0) persist();
        }
    }
}

