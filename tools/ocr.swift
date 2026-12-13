import Vision
import AppKit
// usage: swift ocr.swift img.png -> lines "text\tx\ty\tw\th" in percent from top-left
let path = CommandLine.arguments[1]
let img = NSImage(contentsOfFile: path)!
var r = CGRect(origin: .zero, size: img.size)
let cg = img.cgImage(forProposedRect: &r, context: nil, hints: nil)!
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.usesLanguageCorrection = false
try! VNImageRequestHandler(cgImage: cg).perform([req])
for o in req.results ?? [] {
  guard let t = o.topCandidates(1).first?.string else { continue }
  let b = o.boundingBox
  print(String(format: "%@\t%.1f\t%.1f\t%.1f\t%.1f", t, b.minX*100, (1-b.maxY)*100, b.width*100, b.height*100))
}
