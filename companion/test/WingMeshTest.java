package app.morn.client;

import java.util.ArrayList;
import java.util.HashMap;

public final class WingMeshTest {
    record Point(float x,float y,float z){}
    record Edge(Point a,Point b){}
    static void check(boolean ok){if(!ok)throw new AssertionError("Invalid wing geometry");}
    public static void main(String[] args){
        for(int side:new int[]{-1,1})for(float roll:new float[]{-.26f,-.8f,-1.57f}){
            var wing=new WingMesh(side,roll);
            var points=new ArrayList<Point>();
            wing.shell((x,y,z,nx,ny,nz,rgb,u,v)->{
                check(Math.abs(nx*nx+ny*ny+nz*nz-1)<.0001f);
                points.add(new Point(x,y,z));
            },0x123456,0x111111);
            check(!points.isEmpty() && points.size()%4==0);
            var edges=new HashMap<Edge,Integer>();
            for(int j=0;j<points.size();j++){
                var a=points.get(j);
                var b=points.get(j%4==3?j-3:j+1);
                check(!a.equals(b));
                edges.merge(new Edge(a,b),1,Integer::sum);
            }
            edges.forEach((e,n)->check(n==1 && edges.getOrDefault(new Edge(e.b,e.a),0)==1));
            for(int count:new int[]{1,16})for(int f=0;f<count;f++){
                float start=CapeMotion.frame(f*2,count);
                var base=new ArrayList<Point>();
                wing.print((x,y,z,nx,ny,nz,rgb,u,v)->{
                    check(u>=0 && u<=64 && v>=start && v<=start+64f/count);
                    base.add(new Point(x,y,z));
                },start,count,.008f);
                var glow=new ArrayList<Point>();
                wing.print((x,y,z,nx,ny,nz,rgb,u,v)->glow.add(new Point(x,y,z)),0,1,.021f);
                check(base.size()==32 && glow.size()==base.size());
                for(int k=0;k<base.size();k++){
                    Point b=base.get(k),g=glow.get(k);
                    check(b.x==g.x && b.y==g.y && Math.abs(Math.abs(g.z-b.z)-.013f)<.00001f);
                }
            }
        }
    }
}
