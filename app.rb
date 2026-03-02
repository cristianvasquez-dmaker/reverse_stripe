# frozen_string_literal: true

require "sinatra"
require "sinatra/json"
require "json"

require_relative "lib/database"
require_relative "lib/proxy_client"

# Configuration
TARGET_DOMAIN = ENV.fetch("TARGET_DOMAIN") { raise "TARGET_DOMAIN environment variable is required" }
PROXY_MODE = ENV.fetch("PROXY_MODE", "forward") # "forward" or "record_only"

# Initialize proxy client
PROXY_CLIENT = ProxyClient.new(TARGET_DOMAIN)

# Sinatra configuration
set :public_folder, File.join(__dir__, "public")
set :views, File.join(__dir__, "views")

# Log startup info
puts "=" * 60
puts "Reverse Proxy Started"
puts "=" * 60
puts "Target Domain: #{TARGET_DOMAIN}"
puts "Proxy Mode:    #{PROXY_MODE}"
puts "Inspector UI:  http://localhost:#{settings.port}/_inspector"
puts "=" * 60

# ============================================
# Inspector UI Routes
# ============================================

# Inspector dashboard
get "/_inspector" do
  erb :inspector, locals: {
    target_domain: TARGET_DOMAIN,
    proxy_mode: PROXY_MODE
  }
end

# API: List all requests
get "/_inspector/requests" do
  content_type :json

  page = (params[:page] || 1).to_i
  per_page = (params[:per_page] || 50).to_i
  per_page = [per_page, 100].min # Max 100 per page

  requests = Request.order(Sequel.desc(:created_at))
                    .limit(per_page)
                    .offset((page - 1) * per_page)
                    .all

  total = Request.count

  json({
    requests: requests.map { |r| r.to_api_hash(include_body: false) },
    pagination: {
      page: page,
      per_page: per_page,
      total: total,
      total_pages: (total.to_f / per_page).ceil
    }
  })
end

# API: Get single request details
get "/_inspector/requests/:id" do
  content_type :json

  request_record = Request[params[:id].to_i]
  halt 404, json({ error: "Request not found" }) unless request_record

  json(request_record.to_api_hash(include_body: true))
end

# API: Replay a request
post "/_inspector/requests/:id/replay" do
  content_type :json

  request_record = Request[params[:id].to_i]
  halt 404, json({ error: "Request not found" }) unless request_record

  # Forward the request
  response_data = PROXY_CLIENT.forward(request_record)

  # Create a new request record for the replay
  replay_record = Request.create(
    http_method: request_record.http_method,
    path: request_record.path,
    query_string: request_record.query_string,
    headers: request_record.headers,
    body: request_record.body,
    response_status: response_data[:status],
    response_headers: response_data[:headers].to_json,
    response_body: response_data[:body],
    created_at: Time.now
  )

  json({
    success: true,
    original_id: request_record.id,
    replay_id: replay_record.id,
    response: {
      status: response_data[:status],
      headers: response_data[:headers],
      body: response_data[:body]
    }
  })
end

# API: Delete a request
delete "/_inspector/requests/:id" do
  content_type :json

  request_record = Request[params[:id].to_i]
  halt 404, json({ error: "Request not found" }) unless request_record

  request_record.delete
  json({ success: true })
end

# API: Clear all requests
delete "/_inspector/requests" do
  content_type :json

  Request.dataset.delete
  json({ success: true, message: "All requests cleared" })
end

# ============================================
# Proxy Routes (catch-all)
# ============================================

# Handle all HTTP methods for all paths (except /_inspector)
%w[get post put patch delete options head].each do |http_method|
  send(http_method, "/*") do
    # Skip if this is an inspector route (shouldn't happen, but safety check)
    pass if request.path_info.start_with?("/_inspector")

    # Record the request
    request_record = Request.create_from_rack(request)

    if PROXY_MODE == "record_only"
      # Just record and return 200 OK
      request_record.update(
        response_status: 200,
        response_headers: { "Content-Type" => "text/plain" }.to_json,
        response_body: "OK (record_only mode)"
      )

      status 200
      content_type "text/plain"
      "OK"
    else
      # Forward the request to the target domain
      response_data = PROXY_CLIENT.forward(request_record)

      # Update the request record with the response
      request_record.update(
        response_status: response_data[:status],
        response_headers: response_data[:headers].to_json,
        response_body: response_data[:body]
      )

      # Return the response to the client
      status response_data[:status]

      # Set response headers (excluding hop-by-hop headers)
      response_data[:headers].each do |key, value|
        next if %w[transfer-encoding connection].include?(key.downcase)
        headers[key] = value
      end

      response_data[:body]
    end
  end
end
