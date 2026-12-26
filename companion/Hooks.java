package app.morn.hooks;

import app.morn.client.Attachments;
import app.morn.client.Skins;
import com.mojang.blaze3d.platform.NativeImage;
import io.github.kosmx.emotes.main.EmoteHolder;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.SkinTextureDownloader;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Only the local distance predicate is changed. Server and safety checks remain active.
@Mixin(value=EmoteHolder.class, remap=false)
abstract class MotionMixin {
    @Inject(method="canRunEmote",at=@At("HEAD"),cancellable=true)
    private static void morn$move(AbstractClientPlayer player, CallbackInfoReturnable<Boolean> result) {
        if (player==Minecraft.getInstance().player && player!=null && player.isAlive()) result.setReturnValue(true);
    }
}

@Mixin(value=PlayerInfo.class, remap=false)
abstract class SkinMixin {
    @Inject(method="getSkin",at=@At("RETURN"),cancellable=true)
    private void morn$refresh(CallbackInfoReturnable<PlayerSkin> result) {
        var profile=((PlayerInfo)(Object)this).getProfile().id();
        var updated=Skins.override(profile);
        var base=updated!=null?updated:result.getReturnValue();
        if(base!=null && base.cape()!=null && Attachments.localCape(profile))
            result.setReturnValue(new PlayerSkin(base.body(),null,base.elytra(),base.model(),base.secure()));
        else if(updated!=null) result.setReturnValue(updated);
    }
}

@Mixin(value=SkinTextureDownloader.class, remap=false)
abstract class TextureMixin {
    @Inject(method="registerTextureInManager",at=@At("HEAD"))
    private void morn$texture(ClientAsset.Texture texture, NativeImage image,
                              CallbackInfoReturnable<CompletableFuture<ClientAsset.Texture>> result) {
        Attachments.capture(texture.texturePath(),image);
    }
}

@Mixin(value=net.minecraft.client.model.player.PlayerModel.class,remap=false)
abstract class JointsMixin {
    @Inject(method="setupAnim(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;)V",at=@At("TAIL"))
    private void morn$rig(net.minecraft.client.renderer.entity.state.AvatarRenderState state,
                          org.spongepowered.asm.mixin.injection.callback.CallbackInfo cb){
        Attachments.rig((net.minecraft.client.model.player.PlayerModel)(Object)this,state);
    }
}
@Mixin(value=net.minecraft.client.renderer.entity.EntityRenderer.class,remap=false)
abstract class TagMixin {
    @Inject(method="getNameTag",at=@At("RETURN"),cancellable=true)
    private void morn$tag(net.minecraft.world.entity.Entity entity,CallbackInfoReturnable<net.minecraft.network.chat.Component> result){
        if(entity instanceof AbstractClientPlayer && result.getReturnValue()!=null)
            result.setReturnValue(app.morn.client.Catalog.display(entity.getUUID(),result.getReturnValue()));
    }
}
@Mixin(value=net.minecraft.client.gui.components.PlayerTabOverlay.class,remap=false)
abstract class TabMixin {
    @Inject(method="getNameForDisplay",at=@At("RETURN"),cancellable=true)
    private void morn$list(PlayerInfo info,CallbackInfoReturnable<net.minecraft.network.chat.Component> result){
        if(result.getReturnValue()!=null)result.setReturnValue(app.morn.client.Catalog.display(info.getProfile().id(),result.getReturnValue()));
    }
}
@Mixin(value=net.minecraft.client.gui.Gui.class,remap=false)
abstract class WheelMixin {
    @org.spongepowered.asm.mixin.injection.ModifyVariable(method="setScreen",at=@At("HEAD"),argsOnly=true)
    private net.minecraft.client.gui.screens.Screen morn$wheel(net.minecraft.client.gui.screens.Screen requested){
        return app.morn.client.Wardrobe.intercept(requested);
    }
}
