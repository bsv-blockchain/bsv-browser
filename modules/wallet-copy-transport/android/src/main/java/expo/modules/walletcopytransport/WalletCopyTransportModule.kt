package expo.modules.walletcopytransport

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Copy from BSV Desktop (docs/copy-to-phone.md §4.2): find the desktop's one-time Bonjour
 * instance (_bsvcopy._tcp) with NSD, connect to it with TCP, and carry 4-byte big-endian
 * length-prefixed frames. The frames are Noise messages: this module never sees plaintext.
 * Only a peer on the same link (one of this phone's subnets, or link-local) is connected to.
 */
class WalletCopyTransportModule : Module() {
  private val sockets = ConcurrentHashMap<String, Socket>()
  private val io = Executors.newCachedThreadPool()
  private val context: Context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("WalletCopyTransport")
    Events("onFrame", "onClose")

    AsyncFunction("connect") { instance: String, timeoutMs: Int, allowLoopback: Boolean, promise: Promise -> connect(instance, timeoutMs, allowLoopback, promise) }

    // Test builds only (the JS side calls it only with EXPO_PUBLIC_WALLET_COPY_TEST_LINKS=1): connect
    // to a given address without discovery, for an emulator behind NAT that can't see Bonjour. The
    // same-link rule still applies (an emulator's host, 10.0.2.2, is on its 10.0.2.0/24 link).
    AsyncFunction("connectDirect") { host: String, port: Int, promise: Promise ->
      io.execute {
        try {
          val address = InetAddress.getByName(host)
          if (!isLocal(address)) { promise.reject("not-local", "not-local", null); return@execute }
          val socket = Socket()
          socket.tcpNoDelay = true
          socket.connect(InetSocketAddress(address, port), 5000)
          val id = UUID.randomUUID().toString()
          sockets[id] = socket
          promise.resolve(mapOf("id" to id, "address" to (address.hostAddress ?: "")))
          read(id, socket)
        } catch (e: Exception) { promise.reject("failed", "failed", null) }
      }
    }

    AsyncFunction("send") { id: String, base64: String, promise: Promise ->
      val socket = sockets[id]
      val body = try { Base64.decode(base64, Base64.NO_WRAP) } catch (e: Exception) { null }
      if (socket == null || body == null || body.isEmpty() || body.size > MAX_FRAME) { promise.resolve(false); return@AsyncFunction }
      io.execute {
        try {
          synchronized(socket) {
            val out = DataOutputStream(socket.getOutputStream())
            out.writeInt(body.size) // big-endian
            out.write(body)
            out.flush()
          }
          promise.resolve(true)
        } catch (e: Exception) { promise.resolve(false); finish(id, "closed") }
      }
    }

    Function("close") { id: String -> finish(id, "closed") }
  }

  private fun connect(instance: String, timeoutMs: Int, allowLoopback: Boolean, promise: Promise) {
    val nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
    val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
    val lock = wifi.createMulticastLock("bsv-wallet-copy").apply { setReferenceCounted(false); acquire() }
    val settled = AtomicBoolean(false)
    var discovery: NsdManager.DiscoveryListener? = null
    val done = { result: Any?, error: String? ->
      if (settled.compareAndSet(false, true)) {
        try { discovery?.let { nsd.stopServiceDiscovery(it) } } catch (_: Exception) {}
        try { lock.release() } catch (_: Exception) {}
        if (error != null) promise.reject(error, error, null) else promise.resolve(result)
      }
    }

    discovery = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(serviceType: String) {}
      override fun onDiscoveryStopped(serviceType: String) {}
      override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) { done(null, "failed") }
      override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
      override fun onServiceLost(service: NsdServiceInfo) {}
      override fun onServiceFound(service: NsdServiceInfo) {
        if (service.serviceName != instance || settled.get()) return
        @Suppress("DEPRECATION")
        nsd.resolveService(service, object : NsdManager.ResolveListener {
          override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) { done(null, "failed") }
          override fun onServiceResolved(info: NsdServiceInfo) {
            val host = hostOf(info)
            if (host == null || !(isLocal(host) || (allowLoopback && host.isLoopbackAddress))) { done(null, "not-local"); return }
            io.execute {
              try {
                val socket = Socket()
                socket.tcpNoDelay = true
                socket.connect(InetSocketAddress(host, info.port), 5000)
                if (settled.get()) { socket.close(); return@execute }
                val id = UUID.randomUUID().toString()
                sockets[id] = socket
                done(mapOf("id" to id, "address" to (host.hostAddress ?: "")), null)
                read(id, socket)
              } catch (e: Exception) { done(null, "failed") }
            }
          }
        })
      }
    }
    nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discovery)
    io.execute {
      Thread.sleep(maxOf(1000, timeoutMs).toLong())
      done(null, "not-found")
    }
  }

  @Suppress("DEPRECATION")
  private fun hostOf(info: NsdServiceInfo): InetAddress? =
    if (Build.VERSION.SDK_INT >= 34) info.hostAddresses.firstOrNull { isLocal(it) } else info.host

  /**
   * "In the room": on the same link as one of this phone's interfaces (inside one of its subnets,
   * IPv4 or IPv6; not loopback, not a point-to-point VPN), or link-local. Home networks often give
   * devices global IPv6 addresses, so "private" isn't the test.
   */
  private fun isLocal(address: InetAddress): Boolean {
    if (address.isLinkLocalAddress) return true
    val peer = address.address
    val interfaces = try { NetworkInterface.getNetworkInterfaces()?.toList() ?: emptyList() } catch (e: Exception) { emptyList() }
    for (nif in interfaces) {
      if (!nif.isUp || nif.isLoopback || nif.isPointToPoint) continue
      for (ia in nif.interfaceAddresses) {
        val mine = ia.address.address
        val bits = ia.networkPrefixLength.toInt()
        if (mine.size != peer.size || bits <= 0 || bits >= mine.size * 8) continue
        var same = true
        for (i in 0 until bits) {
          val mask = 0x80 ushr (i % 8)
          if ((peer[i / 8].toInt() and mask) != (mine[i / 8].toInt() and mask)) { same = false; break }
        }
        if (same) return true
      }
    }
    return false
  }

  private fun read(id: String, socket: Socket) {
    try {
      val input = DataInputStream(socket.getInputStream())
      while (true) {
        val length = input.readInt()
        if (length <= 0 || length > MAX_FRAME) { finish(id, "bad-frame"); return }
        val body = ByteArray(length)
        input.readFully(body)
        sendEvent("onFrame", mapOf("id" to id, "data" to Base64.encodeToString(body, Base64.NO_WRAP)))
      }
    } catch (e: Exception) { finish(id, "closed") }
  }

  private fun finish(id: String, reason: String) {
    val socket = sockets.remove(id) ?: return
    try { socket.close() } catch (_: Exception) {}
    sendEvent("onClose", mapOf("id" to id, "reason" to reason))
  }

  companion object {
    private const val SERVICE_TYPE = "_bsvcopy._tcp"
    private const val MAX_FRAME = 65535
  }
}
