import Darwin
import ExpoModulesCore
import Foundation
import Network

/// Copy from BSV Desktop (docs/copy-to-phone.md §4.2): find the desktop's one-time Bonjour
/// instance (`_bsvcopy._tcp`) on the local network or over AWDL (`includePeerToPeer`), connect
/// to it with TCP, and carry 4-byte big-endian length-prefixed frames. The frames are Noise
/// messages: this module never sees plaintext. It connects only to a peer on the same link
/// (one of this phone's subnets, or link-local / AWDL): a copy never leaves the room.
public class WalletCopyTransportModule: Module {
  private let queue = DispatchQueue(label: "bsv.walletcopy")
  private var connections: [String: NWConnection] = [:]
  private static let serviceType = "_bsvcopy._tcp"
  private static let maxFrame = 65535

  public func definition() -> ModuleDefinition {
    Name("WalletCopyTransport")
    Events("onFrame", "onClose")

    /// Find `instance` and connect. Resolves with { id, address }; rejects "not-found",
    /// "not-local" or "failed".
    /// `allowLoopback`: test builds only (a simulator reaches the Mac it runs on over loopback).
    AsyncFunction("connect") { (instance: String, timeoutMs: Int, allowLoopback: Bool, promise: Promise) in
      self.queue.async { self.connect(instance: instance, timeoutMs: timeoutMs, allowLoopback: allowLoopback, promise: promise) }
    }

    AsyncFunction("send") { (id: String, base64: String, promise: Promise) in
      self.queue.async {
        guard let conn = self.connections[id], let body = Data(base64Encoded: base64), !body.isEmpty, body.count <= Self.maxFrame else {
          promise.resolve(false); return
        }
        var frame = Data(count: 4)
        let n = UInt32(body.count).bigEndian
        withUnsafeBytes(of: n) { frame.replaceSubrange(0..<4, with: $0) }
        frame.append(body)
        conn.send(content: frame, completion: .contentProcessed { error in promise.resolve(error == nil) })
      }
    }

    Function("close") { (id: String) in
      self.queue.async { self.finish(id, reason: "closed") }
    }
  }

  private func parameters() -> NWParameters {
    let params = NWParameters.tcp
    params.includePeerToPeer = true // AWDL: a Mac and an iPhone with no router between them
    return params
  }

  private func connect(instance: String, timeoutMs: Int, allowLoopback: Bool, promise: Promise) {
    var settled = false
    let browser = NWBrowser(for: .bonjour(type: Self.serviceType, domain: nil), using: parameters())
    let settle: (Result<[String: String], Error>) -> Void = { result in
      guard !settled else { return }
      settled = true
      browser.cancel()
      switch result {
      case .success(let value): promise.resolve(value)
      // the reason goes in the code: Expo passes an Exception's code to JS, not its description
      case .failure(let error): promise.reject(error.localizedDescription, error.localizedDescription)
      }
    }
    let fail = { (code: String) in settle(.failure(NSError(domain: "WalletCopyTransport", code: 1, userInfo: [NSLocalizedDescriptionKey: code]))) }

    browser.browseResultsChangedHandler = { results, _ in
      guard !settled, let match = results.first(where: {
        if case let .service(name, _, _, _) = $0.endpoint { return name == instance }
        return false
      }) else { return }
      let id = UUID().uuidString
      let conn = NWConnection(to: match.endpoint, using: self.parameters())
      conn.stateUpdateHandler = { state in
        switch state {
        case .ready:
          if settled { conn.cancel(); return } // too late: the caller has given up
          guard let remote = conn.currentPath?.remoteEndpoint, let address = Self.localAddress(remote, allowLoopback: allowLoopback) else {
            conn.cancel(); fail("not-local"); return
          }
          self.connections[id] = conn
          self.readFrame(id, conn)
          settle(.success(["id": id, "address": address]))
        case .failed, .cancelled:
          if !settled { fail("failed") } else { self.finish(id, reason: "closed") }
        default: break
        }
      }
      conn.start(queue: self.queue)
    }
    browser.stateUpdateHandler = { state in if case .failed = state { fail("failed") } }
    browser.start(queue: queue)
    queue.asyncAfter(deadline: .now() + .milliseconds(max(1000, timeoutMs))) { fail("not-found") }
  }

  /// The peer's address when it is on this phone's link (same subnet, link-local, AWDL); nil otherwise.
  private static func localAddress(_ endpoint: NWEndpoint, allowLoopback: Bool) -> String? {
    guard case let .hostPort(host, _) = endpoint else { return nil }
    if allowLoopback {
      if case .ipv4(let v4) = host, [UInt8](v4.rawValue)[0] == 127 { return "\(v4)" }
      if case .ipv6(let v6) = host, v6 == .loopback { return "\(v6)" }
    }
    return isOnLink(host) ? "\(host)" : nil
  }

  private func readFrame(_ id: String, _ conn: NWConnection) {
    conn.receive(minimumIncompleteLength: 4, maximumLength: 4) { header, _, _, error in
      guard error == nil, let header, header.count == 4 else { self.finish(id, reason: "closed"); return }
      let length = Int(header.withUnsafeBytes { $0.load(as: UInt32.self).bigEndian })
      guard length > 0, length <= Self.maxFrame else { self.finish(id, reason: "bad-frame"); return }
      conn.receive(minimumIncompleteLength: length, maximumLength: length) { body, _, _, error in
        guard error == nil, let body, body.count == length else { self.finish(id, reason: "closed"); return }
        self.sendEvent("onFrame", ["id": id, "data": body.base64EncodedString()])
        self.readFrame(id, conn)
      }
    }
  }

  private func finish(_ id: String, reason: String) {
    guard let conn = connections.removeValue(forKey: id) else { return }
    conn.cancel()
    sendEvent("onClose", ["id": id, "reason": reason])
  }
}

/// "In the room": the address is on the same link as one of this device's network interfaces
/// (inside one of our subnets, IPv4 or IPv6; not loopback, not a point-to-point VPN tunnel), or
/// link-local (AWDL peers are). A home network's devices often have global IPv6 addresses, so
/// "private" isn't the test; being on the same link is.
func isOnLink(_ host: NWEndpoint.Host) -> Bool {
  let peer: [UInt8]
  switch host {
  case .ipv4(let a): peer = [UInt8](a.rawValue)
  case .ipv6(let a): peer = [UInt8](a.rawValue)
  default: return false
  }
  if peer.count == 4 && peer[0] == 169 && peer[1] == 254 { return true }
  if peer.count == 16 && peer[0] == 0xfe && (peer[1] & 0xc0) == 0x80 { return true }
  var list: UnsafeMutablePointer<ifaddrs>?
  guard getifaddrs(&list) == 0, let first = list else { return false }
  defer { freeifaddrs(list) }
  var cursor: UnsafeMutablePointer<ifaddrs>? = first
  while let entry = cursor {
    cursor = entry.pointee.ifa_next
    let flags = Int32(entry.pointee.ifa_flags)
    if flags & IFF_LOOPBACK != 0 || flags & IFF_POINTOPOINT != 0 || flags & IFF_UP == 0 { continue }
    guard let addr = entry.pointee.ifa_addr, let mask = entry.pointee.ifa_netmask else { continue }
    var mine: [UInt8] = [], bits: [UInt8] = []
    if Int32(addr.pointee.sa_family) == AF_INET && peer.count == 4 {
      addr.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { p in mine = withUnsafeBytes(of: p.pointee.sin_addr) { Array($0) } }
      mask.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { p in bits = withUnsafeBytes(of: p.pointee.sin_addr) { Array($0) } }
    } else if Int32(addr.pointee.sa_family) == AF_INET6 && peer.count == 16 {
      addr.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { p in mine = withUnsafeBytes(of: p.pointee.sin6_addr) { Array($0) } }
      mask.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { p in bits = withUnsafeBytes(of: p.pointee.sin6_addr) { Array($0) } }
    } else { continue }
    if bits.count != peer.count || bits.allSatisfy({ $0 == 0xff }) || bits.allSatisfy({ $0 == 0 }) { continue }
    if (0..<peer.count).allSatisfy({ (peer[$0] & bits[$0]) == (mine[$0] & bits[$0]) }) { return true }
  }
  return false
}
