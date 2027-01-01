package app.morn.hooks;

import app.morn.client.Attachments;
import app.morn.client.CapeCloth;
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import app.morn.client.CapeWings;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.layers.WingsLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.entity.state.HumanoidRenderState;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import app.morn.client.Skins;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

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

@Mixin(value=WingsLayer.class,remap=false)
abstract class WingsMixin {
    // Target the typed submit, not its compiler-generated bridge.
    @Inject(method="submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/HumanoidRenderState;FF)V",
            at=@At("HEAD"),cancellable=true)
    private void morn$wings(PoseStack stack,SubmitNodeCollector collector,int light,
                            HumanoidRenderState subject,float yaw,float pitch,CallbackInfo callback){
        if(subject instanceof AvatarRenderState avatar && CapeWings.submit(stack,collector,light,avatar))
            callback.cancel();
    }
}

@Mixin(value=CapeLayer.class,remap=false)
abstract class CapeMixin {
    // Leave the original layer in place for remote players, Elytra and hidden capes.
    @Inject(method="submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V",
            at=@At("HEAD"),cancellable=true,require=0)
    private void morn$cloth(PoseStack stack,SubmitNodeCollector collector,int light,
                            AvatarRenderState state,float yaw,float pitch,CallbackInfo callback){
        if(CapeCloth.official(stack,collector,light,state,((CapeLayer)(Object)this).getParentModel()))
            callback.cancel();
    }
}
