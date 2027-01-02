// Optional J8200 regression fixture. Supply CONNECTOR_IMAGE and an optional JSON output path.
#[allow(dead_code)]
#[path="../src/detector.rs"]
mod detector;
fn main(){
 let im=image::open(std::env::var("CONNECTOR_IMAGE").unwrap()).unwrap().into_rgb8();
 let expected=std::env::var("EXPECTED_PADS").map_or(44,|n|n.parse::<usize>().unwrap());
 for scale in [100,50,75,150,200]{
 let im=image::imageops::resize(&im,im.width()*scale/100,im.height()*scale/100,image::imageops::FilterType::Triangle);
 for split in [false,true] {
 let r=detector::detect(&im,&serde_json::json!({"mode":"auto","split_holes":split})).unwrap();
 let ps=r["candidates"].as_array().unwrap();
 assert_eq!(ps.len(),expected,"scale {scale}, split {split}");
 let rotated=image::imageops::rotate90(&im);
 let alt=detector::detect(&rotated,&serde_json::json!({"mode":"auto","split_holes":split})).unwrap();
 assert_eq!(alt["candidates"].as_array().unwrap().len(),expected);
 println!("PASS scale {scale}, split {split}, horizontal and vertical");
 if scale!=100{continue}
 if let Some(output)=std::env::args().nth(1){
    std::fs::write(output,r.to_string()).unwrap();
 }
 }
 }
}
