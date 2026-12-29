package app.morn.client;

import static java.lang.Math.*;

// The same sculpted surface families as the desktop preview. Unit meshes are
// created once and reused for every item, not generated on each render frame.
final class CosmeticGeometry {
    enum Kind { ROUNDED, ORGANIC, FEATHER, GEM, RING, PANEL }
    record Vertex(float x,float y,float z,float nx,float ny,float nz) {}
    private static final Vertex[][] MESHES=new Vertex[Kind.values().length][];
    static {
        for(var kind:Kind.values())MESHES[kind.ordinal()]=build(kind);
    }
    static Kind kind(Catalog.Item item,float[] a){
        float w=a[3],h=a[4],d=a[5];
        if(a[8]>=0)return Kind.PANEL;
        if(item.group().equals("Auras"))return Kind.GEM;
        if(item.slot().equals("neck"))return w<1.5f?Kind.RING:Kind.GEM;
        if(item.group().equals("Wings"))return item.name().equals("Crimson wings")?Kind.ROUNDED:Kind.FEATHER;
        if(item.group().equals("Pets"))return h>1.3f*w&&d>.4f?Kind.FEATHER:Kind.ORGANIC;
        if(item.name().equals("Glacier horns"))return Kind.GEM;
        if(item.slot().equals("band")&&item.name().endsWith("circlet")&&w<2.5f&&h>1.25f)return Kind.GEM;
        return Kind.ROUNDED;
    }
    private static double signed(double x,double p){
        return copySign(pow(abs(x),p),x);
    }
    private static Vertex vertex(double x,double y,double z,double nx,double ny,double nz){
        return new Vertex((float)x,(float)y,(float)z,(float)nx,(float)ny,(float)nz);
    }
    private static Vertex point(Kind kind,int i,int j,int sides,int levels){
        double a=i/(double)sides*PI*2;
        if(kind==Kind.RING){
            double b=j/(double)levels*PI*2,r=.68+.32*cos(b);
            return vertex(r*cos(a),r*sin(a),sin(b),cos(a)*cos(b),sin(a)*cos(b),sin(b));
        }
        double power=kind==Kind.PANEL?.16:kind==Kind.ROUNDED?.40:kind==Kind.GEM?2:1;
        double b=(j/(double)levels-.5)*PI;
        double y=signed(sin(b),power),k=signed(cos(b),power);
        double x=k*signed(cos(a),power),z=k*signed(sin(a),power),n=2/power-1;
        double taper=kind==Kind.FEATHER?.68+.32*(y+1)*.5:1;
        return vertex(x*taper,y,z*taper,signed(x,n),signed(y,n),signed(z,n));
    }
    private static Vertex facet(Vertex v,double m,double ny){
        return vertex(v.x,v.y,v.z,signum(cos(m)),ny,signum(sin(m)));
    }
    private static Vertex[] build(Kind kind){
        boolean ring=kind==Kind.RING,gem=kind==Kind.GEM;
        int sides=gem?4:12,levels=gem?2:ring?6:8;
        Vertex[] out=new Vertex[sides*levels*4];
        int index=0;
        for(int j=0;j<levels;j++)for(int i=0;i<sides;i++){
            Vertex a=point(kind,i,j,sides,levels),b=point(kind,i+1,j,sides,levels),
                c=point(kind,i+1,j+1,sides,levels),d=point(kind,i,j+1,sides,levels);
            if(gem){
                double m=(i+.5)/sides*PI*2,ny=j==0?-1:1;
                a=facet(a,m,ny);b=facet(b,m,ny);c=facet(c,m,ny);d=facet(d,m,ny);
            }
            out[index++]=a;out[index++]=ring?d:b;out[index++]=c;out[index++]=ring?b:d;
        }
        return out;
    }
    static Vertex[] mesh(Kind kind){return MESHES[kind.ordinal()];}
}
